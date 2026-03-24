import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { MedalService } from './medal.service';
import { CreateMedalDto } from './dto/create-medal.dto';
import { UpdateMedalDto } from './dto/update-medal.dto';

@Controller('medal')
export class MedalController {
  constructor(private readonly medalService: MedalService) {}

  @Post()
  create(@Body() createMedalDto: CreateMedalDto) {
    return this.medalService.create(createMedalDto);
  }

  @Get()
  findAll() {
    return this.medalService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.medalService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateMedalDto: UpdateMedalDto) {
    return this.medalService.update(+id, updateMedalDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.medalService.remove(+id);
  }
}
