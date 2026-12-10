export const groups: Array<{
  id: string;
  title: string;
  nav?: string;
  sign: string;
  note: string;
  refreshSec: number;
  session: string;
}>;

export const catalog: Array<{
  id: string;
  name: string;
  symbol: string;
  venue: string;
  group: string;
  primary: string;
  code: string;
  featured?: boolean;
  hideUntilPrice?: boolean;
  seal?: string;
  flag?: string;
}>;
