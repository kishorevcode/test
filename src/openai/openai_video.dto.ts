import { IsNotEmpty, IsString, IsUrl, IsOptional } from 'class-validator';

export class OpenAiVideoDto {
  @IsNotEmpty()
  @IsString()
  @IsUrl()
  videoUrl: string;

  @IsOptional()
  @IsString()
  question?: string;
}


