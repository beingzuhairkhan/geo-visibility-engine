import { Controller, Get, Header, Post, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExportsService } from './exports.service';
@Controller('exports') @UseGuards(JwtAuthGuard)
export class ExportsController {
  constructor(private exportsService: ExportsService) {}
  @Get('questions') @Header('content-type', 'text/csv; charset=utf-8') async questions(@Res() res: Response) { const path = await this.exportsService.questionsCsv(); return res.download(path, 'questions.csv'); }
  @Get('share-of-voice') @Header('content-type', 'text/csv; charset=utf-8') async visibility(@Res() res: Response) { const path = await this.exportsService.shareOfVoiceCsv(); return res.download(path, 'share_of_voice.csv'); }
  @Post('generate') async generate() { const questions = await this.exportsService.questionsCsv(); const visibility = await this.exportsService.shareOfVoiceCsv(); const content = await this.exportsService.contentFiles(); return { questions, visibility, content }; }
}
