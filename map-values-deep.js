import _ from 'lodash';

export default function mapValuesDeep(obj, func) {
  if (!_.isPlainObject(obj)) {
    return obj;
  }
  return _.transform(obj, (result, value, key) => {
    if (_.isPlainObject(value)) {
      result[key] = mapValuesDeep(value, func);
    } else if (_.isArray(value)) {
      result[key] = value.map(v => mapValuesDeep(v, func));
    } else {
      result[key] = func(value);
    }
  }, {});
}
