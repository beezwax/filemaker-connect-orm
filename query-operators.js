// TODO replicate others in https://sequelize.org/docs/v6/core-concepts/model-querying-basics/#operators
// and https://help.claris.com/en/pro-help/content/finding-records.html

export class Like extends String {}
export class Between extends Array {}

export function like(str) {
  return new Like(str);
}
export function between(...arr) {
  return new Between(...arr);
}
export function lt(str) {
  return `<${str}`
}
export function lte(str) {
  return `<=${str}`
}
export function gt(str) {
  return `>${str}`
}
export function gte(str) {
  return `>=${str}`
}
