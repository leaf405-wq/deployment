export function chooseDigits(group: string, price: number): number;

export function parseTencentDocument(text: string): Array<{
  code: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  prev?: number | null;
  time?: string | null;
  amount?: number | null;
  volume?: number | null;
}>;
