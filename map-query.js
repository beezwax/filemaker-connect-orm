import _ from 'lodash';
import cartesian from './cartesian-product.js';
import { Between, Like } from './query-operators.js';

export default function mapQuery({ key, value, currentQuery = [{}], model, association }) {
  if (_.isPlainObject(value)) {
    Object.entries(value).forEach(([k, v]) => {
      const throughAssociation = _.find(model.associations, { accessor: `${key}.${k}` });
      k = throughAssociation?.accessor ?? k;
      association = _.find(model.associations, { accessor: key });
      currentQuery = mapQuery({ key: k, value: v, currentQuery, association, model });
    });
    return currentQuery;
  } else if (Array.isArray(value) && !(value instanceof Between)) {
    const additionalQueries = value.flatMap(v => mapQuery({ key, value: v, model, association }));
    return cartesian(currentQuery, additionalQueries)
      .map(([currQ, addQ]) => ({ ...currQ, ...addQ }));
  }

  const { field: fmKey, set } = association
    ? association.getFmAttribute(key)
    : model.fullAttributes?.[key] ?? {};

  if (!fmKey) {
    throw new Error(`${association ? 'asociation' : 'column'} '${key}' not found`);
  }
  if (typeof value === 'undefined') {
    throw new Error(`undefined value for where parameter: '${key}'`)
  }

  if (value instanceof Between) {
    currentQuery.forEach(q => { q[fmKey] = value.map(set).join('...'); });
  } else if (value instanceof Like) {
    currentQuery.forEach(q => { q[fmKey] = set(value).toString(); });
  } else if (typeof value === 'boolean') {
    currentQuery.forEach(q => { q[fmKey] = Number(set(value)); });
  } else if (['<', '>'].includes(value[0])) {
    currentQuery.forEach(q => { q[fmKey] = value });
  } else {
    currentQuery.forEach(q => { q[fmKey] = `==${set(value)}`; });
  }

  return currentQuery;
}
