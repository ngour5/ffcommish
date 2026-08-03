import { cookies } from 'next/headers';

export async function isCommissioner(): Promise<boolean> {
  const cookieStore = await cookies();
  return cookieStore.get('commissioner_session')?.value === '1';
}
