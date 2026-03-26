import { connect } from "amqplib";
import { env } from "../config/env";

let connection: any = null;
let channel: any = null;

export async function getQueueChannel(): Promise<any> {
  if (channel) return channel;

  if (!connection) {
    connection = await connect(env.RABBITMQ_URL);
  }
  
  channel = await connection.createChannel();
  
  if (!channel) {
    throw new Error("Failed to create RabbitMQ channel");
  }

  return channel;
}

export async function closeQueue() {
  if (channel) await channel.close();
  if (connection) await connection.close();
}
