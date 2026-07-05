import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

const LOCAL_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

@ValidatorConstraint({ name: 'isLocalTimeString', async: false })
class IsLocalTimeStringConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && LOCAL_TIME_PATTERN.test(value);
  }

  defaultMessage(): string {
    return 'must be a 24-hour "HH:mm" time string (e.g. "22:00")';
  }
}

/** Validates a "HH:mm" (24-hour) local-time string, as used for quiet hours and scheduled local fire times. */
export function IsLocalTimeString(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsLocalTimeStringConstraint,
    });
  };
}
