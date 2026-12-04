import EventsBrowser from '@/components/events-site/EventsBrowser';
import { getUpcomingOccurrences } from '@/lib/events/data';

// New events and remaining places refresh at most a minute behind.
export const revalidate = 60;

export default async function EventsHomePage() {
  const occurrences = await getUpcomingOccurrences();
  return <EventsBrowser occurrences={occurrences} />;
}
