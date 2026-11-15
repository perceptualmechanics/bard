// angular.json loads .fountain files as text.
declare module '*.fountain' {
  const source: string;
  export default source;
}
