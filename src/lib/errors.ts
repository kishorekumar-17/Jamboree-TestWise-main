/** An error that carries the HTTP status the API layer should respond with. */
export class AppError extends Error {
  readonly status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

/** Missing or invalid configuration (env vars, credentials). */
export class ConfigError extends AppError {
  constructor(message: string) {
    super(message, 500);
    this.name = "ConfigError";
  }
}
