import type { FinancialPlan } from '../domain';
import { interpretReply, type Reply } from './agent';

export const maxQuestionLength = 400;
export function privateQuestion(question: string) {
  return /(?:\d[\s-]*){8}|[\w.+-]+@[\w.-]+\.\w+|\bsk-[a-z0-9_-]{10,}|\b(?:pin|password|passcode|cvv|cvc|sin|ssn)\b.{0,12}\d/i.test(question);
}

const unavailable = 'Money AI is unavailable right now. Try again later or use a local plan question.';

export class MoneyAIError extends Error {}

export async function askOnline(plan: FinancialPlan, prompt: string, token: string, signal: AbortSignal): Promise<Reply> {
  const question = prompt.trim();
  if (!token) throw new MoneyAIError('Sign in again to use online answers.');
  if (!question || question.length > maxQuestionLength) throw new MoneyAIError('Use a question of up to 400 characters.');
  if (privateQuestion(question)) throw new MoneyAIError('Remove email addresses, account numbers, passwords and other identifiers before sending.');
  // Never serialize the plan, other questions, or the local reply.
  const timer = AbortSignal.timeout(25000);
  try {
    const response = await fetch('/.netlify/functions/planner-ai', {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'origin',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
      signal: AbortSignal.any([signal, timer]),
    });
    if (response.status === 401 || response.status === 403) throw new MoneyAIError('Online answers need a confirmed Planner account. Check your sign-in and try again.');
    if (response.status === 429) throw new MoneyAIError('The question limit was reached or Money AI is busy. Try again later. Local questions are still available.');
    if (response.status === 400 || response.status === 413) throw new MoneyAIError('Shorten your question and remove any identifying details.');
    if (response.status === 504) throw new MoneyAIError('The answer took too long. Your question was not retried.');
    if (!response.ok || response.redirected || !response.headers.get('content-type')?.includes('application/json')) throw new MoneyAIError(unavailable);
    const body = await response.text();
    if (body.length > 8192) throw new MoneyAIError(unavailable);
    signal.throwIfAborted();
    return interpretReply(plan, question, JSON.parse(body));
  } catch (error) {
    if (error instanceof MoneyAIError) throw error;
    if (timer.aborted) throw new MoneyAIError('The answer took too long. Your question was not retried.');
    throw new MoneyAIError(unavailable);
  }
}
