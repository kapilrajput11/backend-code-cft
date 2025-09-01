// validators/IsFutureDate.ts
import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';
import * as path from 'path';

export function IsFutureDate(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isFutureDate',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any, _args: ValidationArguments): boolean {
          if (!value) return false;

          const inputDate = new Date(value);
          const now = new Date();

          // Invalid date
          if (isNaN(inputDate.getTime())) return false;

          // Must be strictly in the future
          return inputDate > now;
        },
        defaultMessage(args: ValidationArguments): string {
          return `${args.property} must be a future date and time.`;
        },
      },
    });
  };
}

export function IsValidExtraLifeCutoff(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isValidExtraLifeCutoff',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(_: any, args: ValidationArguments) {
          const obj = args.object as any;

          // Both must be defined
          if (
            typeof obj.extraLifeCutoffQn !== 'number' ||
            typeof obj.quizQnCount !== 'number'
          ) {
            return false;
          }

          const { isExtraLifeApplicable, extraLifeCutoffQn, quizQnCount } = obj;

          if (isExtraLifeApplicable) {
            return extraLifeCutoffQn > 0 && extraLifeCutoffQn < quizQnCount;
          } else {
            return extraLifeCutoffQn === 0;
          }
        },
        defaultMessage(args: ValidationArguments) {
          const obj = args.object as any;
          if (obj.isExtraLifeApplicable) {
            return `extraLifeCutoffQn must be greater than 0 and less than quizQnCount (${obj.quizQnCount})`;
          }
          return `extraLifeCutoffQn must be 0 when extra life is not applicable`;
        },
      },
    });
  };
}

export function HasExactlyOneCorrectOption(
  validationOptions?: ValidationOptions,
) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'hasExactlyOneCorrectOption',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any[], args: ValidationArguments) {
          if (!Array.isArray(value)) return false;
          const correctCount = value.filter(
            (opt) => opt.isCorrectAnswer === true,
          ).length;
          return correctCount === 1 && value.length === 4;
        },
        defaultMessage(args: ValidationArguments) {
          return 'Please complete question and answer fields.';
        },
      },
    });
  };
}

export function IsValidVideoUrl(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isValidVideoUrl',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(videoUrl: any, args: ValidationArguments) {
          const obj: any = args.object;
          const allowedExtensions = [
            '.mp4',
            '.mov',
            '.avi',
            '.wmv',
            '.flv',
            '.webm',
            '.mkv',
          ];

          if (obj.type !== 'video') return true; // Only validate if type is 'video'

          if (typeof videoUrl !== 'string') return false;

          const ext = path.extname(videoUrl).toLowerCase();
          return allowedExtensions.includes(ext);
        },
        defaultMessage(args: ValidationArguments) {
          return 'Please upload a video file.';
        },
      },
    });
  };
}
