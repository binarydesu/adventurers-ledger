/** An error of the API. `status` is the HTTP status, or 0 when there was no answer. */
export class ApiError extends Error {
	constructor (status, code, message) {
		super(message || code);
		this.status = status;
		this.code = code;
	}
}
