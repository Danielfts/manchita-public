export default interface ChatChunkDto {
  data:
    | {
        content: string;
        type: string;
      }
    | string;
}
