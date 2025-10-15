import _ from 'lodash';
import pluralize from 'pluralize';
import { BelongsTo, BelongsToThrough, HasMany, HasOne } from './associations.js';
import mapQuery from './map-query.js';
import mapSort from './map-sort.js';

export const ERRORS = Symbol.for('errors');
export const FMDATA = Symbol.for('fm-data');

export default class Model {
  static layout = '';

  static attributes = {};

  static init(filemakerConnection) {
    this.filemakerConnection = filemakerConnection;
    this.associations = [];
    this.fullAttributes = Object.fromEntries(
      Object.entries(this.attributes).map(([key, attr]) => {
        let params = attr;
        if (typeof attr === 'string') {
          params = { field: attr };
        }
        const { field, get, set, type } = params;

        return [key, {
            field,
            ...params,
          set: set ?? type?.set ?? (v => v),
          get: get ?? type?.get ?? (v => v),
        }];
      }),
    );
  }

  static get pluralName() {
    return pluralize.plural(_.camelCase(this.name));
  }

  static validAccessor({ as, model, through, isPlural = false }) {
    let accessor = as ?? (isPlural ? model.pluralName : _.camelCase(model.name));
    if (through) {
      accessor = `${through}.${accessor}`;
    }
    if (this.fullAttributes.hasOwnProperty(accessor)) {
      const modelName = _.upperFirst(_.camelCase(this.name));
      throw new Error(`Conflicting association name for ${modelName}.${accessor}`);
    }
    return accessor;
  }

  static hasMany(model, { portal, prefix, as, include }) {
    const accessor = this.validAccessor({ model, as, isPlural: true });
    this.associations.push(new HasMany({ model, portal, prefix, accessor, include }));
  }

  static belongsTo(model, { prefix, as }) {
    const accessor = this.validAccessor({ model, as });
    this.associations.push(new BelongsTo({ model, prefix, accessor }));
  }

  static hasOne(model, { prefix, as }) {
    const accessor = this.validAccessor({ model, as });
    this.associations.push(new HasOne({ model, prefix, accessor }));
  }

  static belongsToThrough(model, { prefix, as, through }) {
    const accessor = this.validAccessor({ model, as, through });
    this.associations.push(new BelongsToThrough({ model, prefix, through, accessor }));
  }

  static mapFmData(data) {
    const mapped = {};

    Object.entries(this.fullAttributes).forEach(([key, { field, get }]) => {
      if (typeof data[field] !== 'undefined') {
        mapped[key] = get(data[field]);
      } else if (typeof data[`${field}(1)`] !== 'undefined') {
        let i = 1;
        const val = []
        while(typeof data[`${field}(${i})`] !== 'undefined') {
          val[i - 1] = data[`${field}(${i})`];
          i++;
        }
        mapped[key] = get(val);
      }
    });

    return mapped;
  }

  #values = {};

  static instantiateFromFmData(row) {
    const instance = new this(this.mapFmData(row.fieldData));

    if (row.recordId) {
      instance.recordId = Number(row.recordId);
    }

    _.sortBy(this.associations, a => Number(a instanceof BelongsToThrough))
      .forEach(association => {
        const associatedData = association.getData(row);
        if (associatedData) {
          _.set(instance, association.accessor.split('.'), associatedData);
        }
      });

    instance[FMDATA] = row;

    return instance;
  }

  static formatAsFmData(data, includeBelongsTo, omitReadOnly) {
    const formatted = {};

    _.forEach(data, (value, key) => {
      const association = _.find(this.associations, { accessor: key });
      if (association instanceof HasMany) {
        _.set(
          formatted,
          ['portalData', association.portal],
          association.formatAsFmData(value, omitReadOnly),
        );
      } else if (association instanceof BelongsTo && includeBelongsTo) {
        formatted.fieldData ||= {};
        Object.assign(formatted.fieldData, association.formatAsFmData(value, omitReadOnly));
      } else if (this.fullAttributes.hasOwnProperty(key)) {
        const { field, set, readOnly } = this.fullAttributes[key];
        if (readOnly && omitReadOnly) {
          return;
        }
        _.set(formatted, ['fieldData', field], set(value));
      }
    });

    return formatted;
  }

  static async create(data, options) {
    const instance = this.build(data, options);
    instance.validate();
    if (!instance.isValid()) {
      throw new Error(instance.formatErrors())
    }
    return this.filemakerConnection.create({
      layout: this.layout,
      ...this.formatAsFmData(data, false),
      ...options,
    });
  }

  static build(data) {
    return new this(data);
  }

  static async findOrCreate(options) {
    const { defaults, where, ...findOptions } = options;
    const foundRecord = await this.findOne({ where, ...findOptions });

    if (foundRecord) {
      return foundRecord;
    }

    return await this.createAndReturn({ ...where, ...defaults }, options);
  }

  static async createAndReturn(data, options) {
    const recordId = await this.create(data, options);
    return this.findByRecordId(recordId, options);
  }

  static async findByRecordId(recordId, options) {
    const record = await this.filemakerConnection.findByRecordId({
      layout: this.layout,
      recordId,
      ...options,
    });
    return this.instantiateFromFmData(record);
  }

  static async findAllWithInfo(options = {}) {
    const {
      layout = this.layout,
      limit,
      offset,
      order,
      rejectOnEmpty = false,
      where = [],
      whereNot = [],
      timeout,
      raw = false,
      ...otherOptions
    } = options;
    const query = [
      ...mapQuery({ value: where, model: this }),
      ...mapQuery({ value: whereNot, model: this }).map(q => ({ ...q, omit: 'true' })),
    ];
    const { data, dataInfo } = await this.filemakerConnection.findAll({
      ...otherOptions,
      layout,
      limit,
      ...(offset && { offset }), // exclude zero or undefined
      query,
      rejectOnEmpty,
      sort: mapSort(order, this),
      ...(typeof timeout !== 'undefined' && { timeout }),
    });

    const mapped = data.map(row  => {
      const instance = this.instantiateFromFmData(row);
      if (raw) {
        return instance.toJSON();
      }
      return instance;
    });

    return { info: dataInfo, data: mapped };
  }

  static async findAll(options) {
    const { data } = await this.findAllWithInfo(options);
    return data;
  }

  static async findOne(options) {
    const records = await this.findAll({ limit: 1, ...options });

    return records?.[0];
  }

  static async findByPk(id, options = {}) {
    const records = await this.findAll({ where: { id }, ...options });

    return records?.[0];
  }

  static async update(recordId, data, script, options) {
    return this.filemakerConnection.update({
      layout: this.layout,
      recordId,
      ...this.formatAsFmData(data, false, true),
      ...(script && { script }),
      ...options,
    });
  }

  static async updateAndReturn(recordId, data, script, options) {
    await this.update(recordId, data, script, options);

    return this.findByRecordId(recordId, options);
  }

  static async destroy(recordId, options) {
    return this.filemakerConnection.delete({
      layout: this.layout,
      recordId,
      ...options,
    });
  }

  static defaultValues() {
    return Object.entries(this.fullAttributes).reduce((acc, [key, attr]) => {
      if (attr.hasOwnProperty('defaultValue')) {
        acc[key] = attr.defaultValue;
      }
      return acc;
    }, {});
  }

  constructor(values) {
    let Model = this.constructor;
    const instance = this;
    Object.assign(instance, this.constructor.defaultValues(), values);

    Object.keys(this.constructor.fullAttributes).forEach(key => {
      if (typeof values[key] !== 'undefined') {
        instance.#values[key] = values[key];
      }
      Object.defineProperty(instance, key, {
        configurable: true,
        set(v) {
          instance.#values[key] = v;
        },
        get() {
          if (typeof instance.#values[key] === 'undefined') {
            throw new Error(`undefined for ${Model.name}.${key}.  May be missing from layout`);
          }
          return instance.#values[key];
        }
      })
    });
    if (!Object.keys(instance).length && !Object.keys(instance.#values).length) {
      return null;
    }
    this[ERRORS] = {
      attributes: {},
      model: [],
      count: 0,
      hasBeenValidated: false,
    };
  }

  addError(error, key) {
    if (key) {
      this[ERRORS].attributes[key] ||= [];
      this[ERRORS].attributes[key].push(error);
    } else {
      this[ERRORS].model.push(error);
    }
    this[ERRORS].count++;
  }

  validate({ skip = [] } = {}) {
    Object.entries(this.constructor.fullAttributes).forEach(([key, attr]) => {
      if (skip.includes(key)) {
        return;
      }

      if (attr.validate) {
        Object.values(attr.validate).forEach(func => {
          try {
            func.call(this, this[key]);
          } catch (err) {
            this.addError(err, key);
          }
        });
      }
      if (attr.required && [null, undefined, ''].includes(this[key])) {
        this.addError(new Error(`${_.startCase(key.replace(/Id$/, ''))} is mandatory`), key);
      }
    });

    if (this.constructor.hasOwnProperty('validate')) {
      Object.entries(this.constructor.validate).forEach(([key, func]) => {
        if (skip.includes(key)) {
          return;
        }

        try {
          func.call(this);
        } catch (err) {
          this.addError(err);
        }
      });
    }

    this[ERRORS].hasBeenValidated = true;
    return this.isValid();
  }

  hasBeenValidated() {
    return this[ERRORS].hasBeenValidated;
  }

  getErrors() {
    return this[ERRORS];
  }

  formatErrors() {
    return Object.entries(this.getErrors().attributes)
      .map(([column, errors]) => errors.map(err => `${column}: ${err.message}`)).flat().join(', ');
  }

  isValid(options) {
    if (!this.hasBeenValidated()) {
      this.validate(options);
    }
    return !this[ERRORS].count;
  }

  setValues(data) {
    Object.assign(this, data);
    Object.assign(this.#values, data);
  }

  async update(data) {
    this.setValues(data);
    if (!this.isValid()) {
      return false;
    }

    if (!this.recordId) {
      const instance = await this.constructor.findByPk(this.id);
      this.recordId = instance.recordId;
    }

    let record;
    try {
      record = await this.constructor.updateAndReturn(this.recordId, data);
    } catch (err) {
      record = this;
      record.addError(err);
      return false;
    }
    return true;
  }

  async save() {
    return this.update(this);
  }

  async destroy() {
    if (!this.recordId) {
      const instance = await this.constructor.findByPk(this.id);
      this.recordId = instance.recordId;
    }
    return this.constructor.filemakerConnection.delete({
      layout: this.constructor.layout,
      recordId: this.recordId,
    });
  }

  toJSON() {
    return this.#values;
  }
}
