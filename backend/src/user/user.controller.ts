import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UploadedFile,
  BadRequestException,
  UseInterceptors,
  Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto';
import { FindUsersQueryDto } from './dto/find-users-query.dto';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { RotateUserPasswordsDto } from './dto/rotate-user-passwords.dto';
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

  @Post('import/csv')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  importUsersCsv(@UploadedFile() file?: { buffer: Buffer }) {
    if (!file) {
      throw new BadRequestException('CSV file is required');
    }

    const csvContent = file.buffer.toString('utf-8');
    return this.userService.importFromCsv(csvContent);
  }

  /**
   * Bulk password rotation. Declared before the `:id` routes so the static
   * path can never be shadowed by a parameterised one.
   */
  @Post('passwords/rotate')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  rotatePasswords(@Body() rotateUserPasswordsDto: RotateUserPasswordsDto) {
    return this.userService.rotatePasswords(rotateUserPasswordsDto);
  }

  @Get()
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findAll(@Query() query: FindUsersQueryDto) {
    return this.userService.findAll(query);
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
  update(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
    @RequestUserId() actorId: string,
  ) {
    return this.userService.update(id, updateUserDto, actorId);
  }

  @Patch(':id/password')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  resetPassword(
    @Param('id') id: string,
    @Body() resetUserPasswordDto: ResetUserPasswordDto,
    @RequestUserId() actorId: string,
  ) {
    return this.userService.resetPassword(id, resetUserPasswordDto, actorId);
  }

  @Delete(':id')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  remove(@Param('id') id: string, @RequestUserId() actorId: string) {
    return this.userService.remove(id, actorId);
  }

  @Delete(':id/medals')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  clearMedals(@Param('id') id: string) {
    return this.userService.clearAcquiredMedals(id);
  }
}
