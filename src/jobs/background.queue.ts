import { Queue } from "bullmq";
import { createQueueConnection } from "../redis/bullmq.connection.js";

export const QUEUE_PREFIX = "buku-uang";
export const BACKGROUND_QUEUE = "background";

export const backgroundConnection = createQueueConnection();

export const backgroundQueue = new Queue(BACKGROUND_QUEUE, {
  connection: backgroundConnection,
  prefix: QUEUE_PREFIX,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 5000,
    },
    removeOnComplete: {
      count: 100,
    },
    removeOnFail: {
      count: 1000,
    }
  }
})
