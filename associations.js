import _ from 'lodash';

export class Association {
  /**
   * @param {Object} model
   * @param {String} prefix
   * @param {String} accessor
   * @returns {Promise<Association>}
   */
  constructor({ model, prefix, accessor }) {
    this.prefix = prefix;
    this.target = model;
    this.accessor = accessor;
    if (!prefix) {
      throw new Error('Prefix required for association');
    }
  }

  getFmAttribute(key) {
    if (key === 'recordId') {
      return key;
    }
    const mappedAttribute = this.target.fullAttributes[key];
    if (!mappedAttribute || mappedAttribute.readOnly) {
      return null;
    }
    `${this.prefix}::${mappedAttribute.field}`
    return {
      ...mappedAttribute,
      field: `${this.prefix}::${mappedAttribute.field}`
    };
  }

  mapAssociated(row, prefix = this.prefix) {
    return _.chain(row)
      .pickBy((v, k) => k.includes(`${prefix}::`))
      .mapKeys((v, k) => k.replace(`${prefix}::`, ''))
      .value();
  }

  formatAsFmData(row) {
    const formatted = {};
    Object.entries(row).forEach(([k, v]) => {
      const { field: fmKey } = this.getFmAttribute(k);
      if (fmKey) {
        formatted[fmKey] = v;
      }
    });
    return formatted;
  }
}

export class BelongsTo extends Association {
  getData(row) {
    const associatedData = this.mapAssociated(row.fieldData);
    if (!Object.keys(associatedData).length) {
      return null;
    }
    return this.target.instantiateFromFmData({ fieldData: associatedData });
  }
}

export class HasOne extends BelongsTo {}

export class BelongsToThrough extends BelongsTo {
  /**
   * @param {String} params.prefix
   * @param {Object} params.model
   * @param {Object} params.through
   * @returns {Promise<BelongsToThrough>}
   */
  constructor(params) {
    super(params);
    this.through = params.through;
  }
}

export class HasMany extends Association {
  /**
   * @param {String} params.portal
   * @param {String} params.prefix
   * @param {Object} params.model
   * @param {Object} params.include
   * @returns {Promise<HasMany>}
   */
  constructor(params) {
    super(params);
    this.portal = params.portal;
    this.include = params.include ?? [];
    if (!params.portal) {
      throw new Error('Portal required for HasMany association');
    }
  }

  getData(row) {
    const portalData = row.portalData?.[this.portal];

    if (!portalData) {
      return null;
    }

    return portalData.map(portalRow => {
      const instance = this.target.instantiateFromFmData({
        recordId: portalRow.recordId,
        fieldData: this.mapAssociated(portalRow),
      });

      this.include.forEach(({ model, prefix, as }) => {
        const accessor = this.target.validAccessor({ model, as });
        instance[accessor] = model.instantiateFromFmData({
          fieldData: this.mapAssociated(portalRow, prefix),
        });
      });

      return instance
    });
  }

  formatAsFmData(rows) {
    return rows.map(row => super.formatAsFmData(row));
  }
}
