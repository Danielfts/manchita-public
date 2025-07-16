import { IsEnum } from 'class-validator';

export enum ReactionType {
  LIKE = 'like',
  DISLIKE = 'dislike',
  NONE = 'none',
}

export class ReactionDto {
  @IsEnum(ReactionType)
  reaction!: ReactionType;
}
