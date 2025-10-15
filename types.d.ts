import { Between, Like } from "./query-operators";
import { BelongsTo, BelongsToThrough, HasMany, HasOne } from "./associations";

interface IFieldData {
  [key: string]: string | number;
}

interface IFileMakerResponseRow {
  fieldData: IFieldData;
  portalData: Record<string, IFieldData[]>;
  recordId: string;
  modId: string;
}

interface IFindAllParams {
  layout?: string;
  limit?: number;
  offset?: number;
  rejectOnEmpty?: boolean;
  query?: object[];
  sort?: Array<[string, "asc" | "desc"]>;
  timeout?: number;
}

interface IDataInfo {
  database: string;
  layout: string;
  table: string;
  totalRecordCount: number;
  foundCount: number;
  returnedCount: number;
}

interface IFilemakerConnection {
  create(params: {
    layout: string;
    fieldData: object;
    portalData?: object;
  }): Promise<number>;
  update(params: {
    recordId: number;
    layout: string;
    fieldData: object;
    portalData?: object;
  }): Promise<IFileMakerResponseRow>;
  delete(params: { layout: string; recordId: number }): Promise<object>;
  findByRecordId(params: {
    recordId: number;
    layout: string;
  }): Promise<IFileMakerResponseRow>;
  findAll(params: IFindAllParams): Promise<IFileMakerResponseRow[]>;
  findAllWithDataInfo(params: IFindAllParams): Promise<{ data: IFileMakerResponseRow[], info: IDataInfo }>;
  runScript(params: {
    layout: string;
    script: string;
    param?: string | number;
    timeout?: number;
  }): Promise<object>;
}

interface IDataType {
  name: string;
  get: function;
  set: function;
}

type TArrayDataType = (type: IDataType) => IDataType

type TDataType = TArrayDataType | IDataType;

type TAttribute =
  | string
  | {
      field?: string;
      readOnly?: boolean;
      type?: TDataType;
      validate?: function;
      required?: boolean;
      set?: function;
      get?: function;
    };

type TFullAttribute = {
  field: string;
  readOnly: boolean;
  type?: TDataType;
  set: function;
  get: function;
};

type TAssociation = BelongsTo | BelongsToThrough | HasMany | HasOne;

interface IERRORS {
  hasBeenValidated: boolean;
  attributes: Record<string, string>;
  model: Record<string, string>;
}

declare module "filemaker-connect-orm" {
  export interface IFindParams {
    includeInfo?: boolean;
    layout?: string;
    limit?: number;
    offset?: number;
    order?: Array<string[]>;
    rejectOnEmpty?: boolean;
    where?: object | object[];
    whereNot?: object | object[];
    timeout?: number;
    raw?: boolean;
  }

  export interface IFindOrCreateParams {
    defaults?: object;
    layout?: string;
    where: object;
    timeout?: number;
    raw?: boolean;
  }

  type TDataTypeKey = "ARRAY" | "PERCENTAGE" | "NUMBER" | "BOOLEAN" | "JSON" | "DATE" | "DATETIME" | "STRING";

  export const DataTypes: Record<TDataTypeKey, IDataType> & { ARRAY: (type: IDataType) => IDataType };
  export type Attributes = Record<string, TAttribute>;

  export function between(
    start: string | number,
    end: string | number,
  ): Between;
  export function like(str: string): Like;
  export function lt(str: string): string;
  export function lte(str: string): string;
  export function gt(str: string): string;
  export function gte(str: string): string;

  export const ERRORS: symbol;
  export const FMDATA: symbol;

  export abstract class Model {
    static attributes: Attributes;
    static layout: string;
    static models: Record<string, new () => Model>;
    static fullAttributes: Record<string, TFullAttribute>;
    static associations: TAssociation[];
    static [ERRORS]: IERRORS;

    static init(filemakerConnection: IFilemakerConnection);
    static associate(models: Record<string, this>);

    static hasMany(
      model: Model,
      params: {
        portal: string;
        prefix: string;
        as: string;
        include: Array<{
          model: string;
          prefix: string;
          as?: string;
        }>;
      },
    );
    static belongsTo(model: Model, params: { prefix: string; as?: string });
    static hasOne(model: Model, params: { prefix: string; as?: string });
    static belongsToThrough(
      model: Model,
      params: { prefix: string; as?: string; through: string },
    );

    static create(data: any, options?: { layout?: string }): Promise<number>;
    static createAndReturn<T = this>(
      data: any,
      options?: { layout?: string },
    ): Promise<T>;
    static build<T = this>(data: any): T;
    static findOrCreate<T = this>(params: IFindOrCreateParams): Promise<T>;
    static findByRecordId<T = this>(
      recordId,
      options?: { layout?: string },
    ): Promise<T>;
    static findAll<T = this>(params?: IFindParams): Promise<T[]>;
    static findOne<T = this>(params?: IFindParams): Promise<T>;
    static findByPk<T = this>(id: string | number, IFindParams?): Promise<T>;
    static update(
      recordId: number,
      data: object,
      script?: string,
      options?: { layout?: string },
    ): Promise<number>;
    static updateAndReturn<T = this>(
      recordId: number,
      data: object,
      script?: string,
      options?: { layout?: string },
    ): Promise<T>;
    static destroy(recordId: number, options?: { layout?: string });

    constructor(values?: object);

    validate(params: { skip: string[] }): boolean;
    hasBeenValidated(): boolean;
    getErrors(): IERRORS;
    isValid(): boolean;
    setValues(data: object): void;
    update(data: object): Promise<boolean>;
    save(): Promise<boolean>;
    destroy(): Promise<boolean>;
    toJSON<T = this>(): T;
  }
}
