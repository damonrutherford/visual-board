export interface User { id: string; name: string; email: string }
export interface BoardInfo { id: string; name: string; createdAt: string; updatedAt: string; deletedAt: string | null }
export class ApiError extends Error { constructor(message: string, readonly status: number) { super(message) } }
