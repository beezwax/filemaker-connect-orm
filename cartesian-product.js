export default function cartesian(...arrays) {
  return arrays.reduce((a, b) => a.flatMap(aa => b.map(bb => [aa, bb].flat())));
}
