import BaseError from './BaseError';

export default class CustomApiError extends BaseError {
  readonly status: number;
  readonly url: string;

  constructor(status: number, url: string) {
    super(`API Error: ${status} - ${url}`);
    this.name = 'CustomApiError';
    this.status = status;
    this.url = url;
  }
}
