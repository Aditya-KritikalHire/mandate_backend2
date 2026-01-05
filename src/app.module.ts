import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'node:path';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import { MandateModule } from './mandate/mandate.module';
import { SmaModule } from './sma/sma.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { AiControlModule } from './ai-control/ai-control.module';

import { VerificationCode } from './auth/verification-code.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        join(__dirname, '..', '.env'),
        '.env',
        'mandate_backend/.env',
      ],
    }),

    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri:
          configService.get<string>('MONGO_URI') ??
          configService.get<string>('MONGO_URL'),
        dbName: configService.get<string>('MONGO_DB_NAME'),
      }),
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const type = (configService.get<string>('DATABASE_TYPE') ??
          'sqlite') as 'sqlite' | 'postgres';

        if (type === 'sqlite') {
          const databasePath =
            configService.get<string>('DATABASE_PATH') ?? 'data/mandate.sqlite';
          return {
            type: 'sqlite',
            database: join(process.cwd(), databasePath),
            entities: [VerificationCode],
            synchronize: true,
          };
        }

        const url = configService.get<string>('DATABASE_URL');
        if (!url) {
          throw new Error('DATABASE_URL must be provided for Postgres');
        }

        return {
          type: 'postgres',
          url,
          entities: [VerificationCode],
          synchronize: true,
        };
      },
    }),

    UsersModule,
    AuthModule,
    MandateModule,
    SmaModule,
    AiControlModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
