export type ProviderResponse = {
  success: boolean;
  messageId?: string;
  error?: string;
  retryable: boolean;
};

export interface Provider {
  name: string;
  channel: "email" | "sms" | "push" | "inapp";
  send(recipient: string, data: any): Promise<ProviderResponse>;
}
