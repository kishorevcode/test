import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import * as fs from 'fs-extra';
import * as path from 'path';
import * as os from 'os';
import axios from 'axios';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';

// Set ffmpeg and ffprobe paths
ffmpeg.setFfmpegPath(ffmpegInstaller.path);
ffmpeg.setFfprobePath(ffprobeInstaller.path);

@Injectable()
export class OpenAiService {
  private readonly client: OpenAI;

  constructor(private readonly config: ConfigService) {
    let apiKey = this.config.get<string>('OPENAI_API_KEY');
    apiKey = apiKey?.trim();
    if (apiKey?.startsWith('"') && apiKey?.endsWith('"')) {
      apiKey = apiKey.slice(1, -1).trim();
    }
    if (apiKey?.startsWith("'") && apiKey?.endsWith("'")) {
      apiKey = apiKey.slice(1, -1).trim();
    }

    if (!apiKey) {
      throw new Error(
        'OPENAI_API_KEY is missing. Create ai/.env with OPENAI_API_KEY=... and restart the server.',
      );
    }

    this.client = new OpenAI({ apiKey });
  }

  async analyzeVideoFromFile(videoFilePath: string, userQuestion?: string) {
    const systemPrompt = `You are a helpful AI assistant that analyzes videos. 
When a user sends you video frames, carefully analyze them and:
1. Describe what you see in the video in detail
2. Ask insightful questions about the video content that would help the user understand or discuss the video better
3. If the user asks a specific question, answer it based on what you see in the video frames

Be observant and ask questions about:
- Objects, people, animals, or things visible in the video
- Actions or movements happening
- Locations or settings
- Colors, shapes, and visual details
- Any interesting or notable aspects

Format your response with:
- A brief description of what you see
- 3-5 thoughtful questions about the video content`;

    const tempDir = path.join(os.tmpdir(), `video-analysis-${Date.now()}`);
    const framesDir = path.join(tempDir, 'frames');

    try {
      // Create temp directory for frames
      await fs.ensureDir(framesDir);

      // Use the uploaded file directly
      const videoPath = videoFilePath;

      // Extract frames from video (extract 5 frames evenly spaced)
      await new Promise<void>((resolve, reject) => {
        ffmpeg(videoPath)
          .on('end', () => resolve())
          .on('error', (err) => reject(err))
          .screenshots({
            timestamps: ['10%', '30%', '50%', '70%', '90%'],
            filename: 'frame-%s.png',
            folder: framesDir,
          });
      });

      // Read frames and convert to base64
      const frameFiles = await fs.readdir(framesDir);
      const frameImages = await Promise.all(
        frameFiles
          .filter((file) => file.endsWith('.png'))
          .map(async (file) => {
            const framePath = path.join(framesDir, file);
            const imageBuffer = await fs.readFile(framePath);
            return imageBuffer.toString('base64');
          }),
      );

      // Prepare content for OpenAI API
      const userContent: any[] = [
        {
          type: 'text',
          text:
            userQuestion ||
            'Please analyze these video frames and ask me questions about what you see.',
        },
        ...frameImages.map((base64Image) => ({
          type: 'image_url',
          image_url: {
            url: `data:image/png;base64,${base64Image}`,
          },
        })),
      ];

      // Call OpenAI API
      const resp = await this.client.chat.completions.create({
        model: 'gpt-4o', // GPT-4o supports vision
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: userContent,
          },
        ],
        max_tokens: 1000,
      });

      return {
        analysis: resp.choices[0]?.message?.content ?? 'No response generated',
        model: 'gpt-4o',
        framesAnalyzed: frameImages.length,
      };
    } catch (error: any) {
      throw new Error(
        `Video analysis failed: ${error.message || 'Unknown error'}`,
      );
    } finally {
      // Clean up temp files (frames directory)
      try {
        await fs.remove(tempDir);
      } catch (cleanupError) {
        console.error('Failed to cleanup temp files:', cleanupError);
      }
      // Clean up uploaded file
      try {
        await fs.remove(videoFilePath);
      } catch (cleanupError) {
        console.error('Failed to cleanup uploaded file:', cleanupError);
      }
    }
  }

  async analyzeVideo(videoUrl: string, userQuestion?: string) {
    const systemPrompt = `You are a helpful AI assistant that analyzes videos. 
When a user sends you video frames, carefully analyze them and:
1. Describe what you see in the video in detail
2. Ask insightful questions about the video content that would help the user understand or discuss the video better
3. If the user asks a specific question, answer it based on what you see in the video frames

Be observant and ask questions about:
- Objects, people, animals, or things visible in the video
- Actions or movements happening
- Locations or settings
- Colors, shapes, and visual details
- Any interesting or notable aspects

Format your response with:
- A brief description of what you see
- 3-5 thoughtful questions about the video content`;

    const tempDir = path.join(os.tmpdir(), `video-analysis-${Date.now()}`);
    const videoPath = path.join(tempDir, 'video.mp4');
    const framesDir = path.join(tempDir, 'frames');

    try {
      // Create temp directory
      await fs.ensureDir(tempDir);
      await fs.ensureDir(framesDir);

      // Download video from URL
      const response = await axios({
        url: videoUrl,
        method: 'GET',
        responseType: 'stream',
      });

      const writer = fs.createWriteStream(videoPath);
      response.data.pipe(writer);

      await new Promise((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
      });

      // Extract frames from video (extract 5 frames evenly spaced)
      await new Promise<void>((resolve, reject) => {
        ffmpeg(videoPath)
          .on('end', () => resolve())
          .on('error', (err) => reject(err))
          .screenshots({
            timestamps: ['10%', '30%', '50%', '70%', '90%'],
            filename: 'frame-%s.png',
            folder: framesDir,
          });
      });

      // Read frames and convert to base64
      const frameFiles = await fs.readdir(framesDir);
      const frameImages = await Promise.all(
        frameFiles
          .filter((file) => file.endsWith('.png'))
          .map(async (file) => {
            const framePath = path.join(framesDir, file);
            const imageBuffer = await fs.readFile(framePath);
            return imageBuffer.toString('base64');
          }),
      );

      // Prepare content for OpenAI API
      const userContent: any[] = [
        {
          type: 'text',
          text:
            userQuestion ||
            'Please analyze these video frames and ask me questions about what you see.',
        },
        ...frameImages.map((base64Image) => ({
          type: 'image_url',
          image_url: {
            url: `data:image/png;base64,${base64Image}`,
          },
        })),
      ];

      // Call OpenAI API
      const resp = await this.client.chat.completions.create({
        model: 'gpt-4o', // GPT-4o supports vision
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: userContent,
          },
        ],
        max_tokens: 1000,
      });

      return {
        analysis: resp.choices[0]?.message?.content ?? 'No response generated',
        model: 'gpt-4o',
        framesAnalyzed: frameImages.length,
      };
    } catch (error: any) {
      throw new Error(
        `Video analysis failed: ${error.message || 'Unknown error'}`,
      );
    } finally {
      // Clean up temp files
      try {
        await fs.remove(tempDir);
      } catch (cleanupError) {
        console.error('Failed to cleanup temp files:', cleanupError);
      }
    }
  }
}
