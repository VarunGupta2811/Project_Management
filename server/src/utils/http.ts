export function getRouteParam(value: string | string[] | undefined, name: string) {
  if (typeof value !== "string" || value.length === 0) {
    const error = new Error(`Missing route parameter: ${name}`) as Error & {
      status: number;
      code: string;
    };
    error.status = 400;
    error.code = "INVALID_ROUTE_PARAM";
    throw error;
  }
  return value;
}
