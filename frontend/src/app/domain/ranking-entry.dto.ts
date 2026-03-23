export interface BestMedalDto {
  id: string;
  name: string;
  icon: string;
  chapterId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

class RankingEntryDto {
  position!: number;
  name!: string;
  program!: string;
  points!: number;
  bestMedal!: BestMedalDto | null;
}

export default RankingEntryDto;
