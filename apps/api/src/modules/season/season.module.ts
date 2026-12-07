import { Module } from '@nestjs/common';

import { StaffModule } from '../staff/staff.module';
import { AdminSeasonController, SeasonController } from './season.controller';
import { SeasonService } from './season.service';

@Module({
  imports: [StaffModule],
  controllers: [SeasonController, AdminSeasonController],
  providers: [SeasonService],
  exports: [SeasonService],
})
export class SeasonModule {}
