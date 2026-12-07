import type { SeasonStateDto } from '@lean-poizon/shared';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { type StaffAccount, StaffRole } from '@prisma/client';
import { IsString } from 'class-validator';

import { CurrentStaff } from '../staff/decorators/current-staff.decorator';
import { JwtStaffAuthGuard } from '../staff/guards/jwt-staff-auth.guard';
import { isMode, SeasonService } from './season.service';

export class SetSeasonDto {
  @IsString()
  mode!: string;
}

/** Public: the theme to show (no login needed — the login screen can be festive too). */
@Controller('season')
export class SeasonController {
  constructor(@Inject(SeasonService) private readonly season: SeasonService) {}

  @Get()
  get(): Promise<SeasonStateDto> {
    return this.season.state();
  }
}

/** Owner switch: «Оформление» auto / a theme / off. */
@Controller('admin/season')
@UseGuards(JwtStaffAuthGuard)
export class AdminSeasonController {
  constructor(@Inject(SeasonService) private readonly season: SeasonService) {}

  @Get()
  get(): Promise<SeasonStateDto> {
    return this.season.state();
  }

  @Patch()
  set(@CurrentStaff() staff: StaffAccount, @Body() dto: SetSeasonDto): Promise<SeasonStateDto> {
    if (!staff || staff.role !== StaffRole.ADMIN)
      throw new ForbiddenException('Доступно только администратору.');
    if (!isMode(dto.mode)) throw new BadRequestException('Неизвестное оформление.');
    return this.season.setMode(dto.mode);
  }
}
