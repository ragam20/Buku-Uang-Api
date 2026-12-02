export interface AccountResponse {
  id: string;
  name: string;
  balance: string;
  currency: {
    id: string;
    code: string;
    name: string;
    symbol: string;
    decimalPlaces: number;
  };
}
