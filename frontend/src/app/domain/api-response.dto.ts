interface ApiResponse<T> {
  status: string;
  message: string;
  data: T;
  errors?: string[];
}

export default ApiResponse;
