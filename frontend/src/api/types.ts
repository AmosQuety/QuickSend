export interface Application {
  id: string;
  name: string;
  api_key: string;
  type: 'web' | 'mobile' | 'other';
  created_at: string;
}

export interface Notification {
  id: string;
  application_id: string;
  event_name: string;
  recipient_id: string;
  channel: 'email' | 'sms' | 'push' | 'inapp';
  priority: 'immediate' | 'transactional' | 'batch';
  status: 'queued' | 'processing' | 'sent' | 'delivered' | 'failed';
  created_at: string;
  applications?: {
    name: string;
  };
}

export interface Template {
  id: string;
  event_name: string;
  channel: string;
  template_content: string;
  language: string;
  created_at: string;
}

export interface HealthStatus {
  status: string;
  timestamp: string;
  services: {
    database: string;
    queue: string;
    redis: string;
  };
}
