export class ForumError extends Error {
  constructor(
      message: string,
      public readonly status?: number,
      options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'ForumError';
  }
}