export type ClassValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ClassValue[]
  | Record<string, boolean | null | undefined>;

function appendClass(out: string[], value: ClassValue): void {
  if (!value) return;
  if (typeof value === 'string' || typeof value === 'number') {
    const str = String(value).trim();
    if (str) out.push(str);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) appendClass(out, item);
    return;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (v) out.push(k);
    }
  }
}

export function cn(...inputs: ClassValue[]): string {
  const classes: string[] = [];
  for (const input of inputs) appendClass(classes, input);
  return classes.join(' ');
}
