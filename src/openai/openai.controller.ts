import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { OpenAiService } from './openai.service';
import { diskStorage } from 'multer';
import { extname } from 'path';

@Controller('openai')
export class OpenAiController {
  constructor(private readonly openai: OpenAiService) {}

  @Post('video')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: diskStorage({
        destination: './uploads',
        filename: (req, file, cb) => {
          const uniqueSuffix =
            Date.now() + '-' + Math.round(Math.random() * 1e9);
          const ext = extname(file.originalname);
          cb(null, `video-${uniqueSuffix}${ext}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        const allowedMimes = [
          'video/mp4',
          'video/mpeg',
          'video/quicktime',
          'video/x-msvideo',
          'video/webm',
          'video/x-matroska',
        ];
        if (allowedMimes.includes(file.mimetype)) {
          cb(null, true);
        } else {
          cb(
            new Error('Invalid file type. Only video files are allowed.'),
            false,
          );
        }
      },
      limits: {
        fileSize: 100 * 1024 * 1024, // 100MB limit
      },
    }),
  )
  async analyzeVideo(
    @UploadedFile() file: Express.Multer.File,
    @Body('question') question?: string,
  ) {
    if (!file) {
      throw new Error('Video file is required');
    }
    return this.openai.analyzeVideoFromFile(file.path, question);
  }
}