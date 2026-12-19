import React from 'react';
import {ScrollView, Text} from 'react-native';
import {Card, s} from '../components/ui';

const GROUPS: [string, string[]][] = [
  ['Talking', ['“Spectrum”, then your question', '“Spectrum”, then “start” for command mode, “end” to stop', '“What time is it?”', '“Remember that my exam is on Friday”']],
  ['Reminders and tasks', ['“Remind me to study at 6 pm”', '“Remind me to exercise at 7 am every day”', '“Add task finish homework”', '“Complete task homework”', '“Clear my reminders”']],
  ['Calendar', ['“Schedule physics revision tomorrow at 6 pm”', '“Free slots tomorrow”', '“What’s my timetable?”', '“Cancel meeting physics”']],
  ['Clients', ['“Add clients Ravi, Sita and Arjun”', '“Add note for Ravi that he wants a website”', '“I contacted Ravi”', '“Who has gone quiet?”', '“Book Ravi tomorrow at 3 pm”']],
  ['Apps and the web', ['“Open YouTube”', '“Search for best laptops”', '“News today”, “News about cricket”', '“What’s the weather in Ludhiana?”']],
  ['Phone', ['“Read my notifications”', '“Answer the call”', '“Turn on speakerphone”', '“Call 9876543210”']],
  ['Start fresh', ['“Reset everything”, then “confirm”']],
];

export default function HelpScreen() {
  return (
    <ScrollView>
      <Text style={s.title}>What can I say?</Text>
      {GROUPS.map(([title, lines]) => (
        <Card key={title} title={title}>
          {lines.map(l => <Text key={l} style={[s.text, {marginVertical: 2}]}>{l}</Text>)}
        </Card>
      ))}
    </ScrollView>
  );
}
