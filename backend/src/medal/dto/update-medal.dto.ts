import { PartialType } from '@nestjs/swagger';
import { CreateMedalDto } from './create-medal.dto';

export class UpdateMedalDto extends PartialType(CreateMedalDto) {}
