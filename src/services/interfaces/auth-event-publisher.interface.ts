import type { OtpRequestedEventDto } from '../../dtos/auth.dto.js';

export interface IAuthEventPublisher {
  publishOtpRequested(payload: OtpRequestedEventDto): Promise<void>;
}
