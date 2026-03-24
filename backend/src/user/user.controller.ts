import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRole } from './entities/user.entity';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  create(@Body() createUserDto: CreateUserDto) {
    return this.userService.create(createUserDto);
  }

  @Get()
  findAll() {
    return this.userService.findAll();
  }

  @Get('ranking')
  findRanking() {
    return this.userService.findRanking();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.userService.findOne(id);
  }

  @Patch(':id')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.userService.update(id, updateUserDto);
  }

  @Patch(':id/password')
  @Roles(UserRole.ROOT)
  resetPassword(
    @Param('id') id: string,
    @Body() resetUserPasswordDto: ResetUserPasswordDto,
  ) {
    return this.userService.resetPassword(id, resetUserPasswordDto);
  }

  @Delete(':id')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  remove(@Param('id') id: string) {
    return this.userService.remove(id);
  }

  @Delete(':id/medals')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  clearMedals(@Param('id') id: string) {
    return this.userService.clearAcquiredMedals(id);
  }
}
