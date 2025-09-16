import _ from 'lodash';
import mapQuery from './map-query.js';
import mapValuesDeep from './map-values-deep.js';

export default function mapSort(order, model) {
  return order?.map(([key, direction = 'asc']) => {
    if (_.isPlainObject(key)) {
      key = mapValuesDeep(key, propName => ({ [propName]: propName }));
    }
    const mappedField = mapQuery({ key, value: key, model });
    const fieldName = Object.keys(mappedField[0])[0];
    const sortOrder = direction.toLowerCase() === 'desc' ? 'descend' : 'ascend';

    return { fieldName, sortOrder };
  });
}
