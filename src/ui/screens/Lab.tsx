import { useEffect, useState } from 'react';
import { loadLab, useLab } from '../../store/lab';
import { Page, Segmented } from '../components/kit';
import { useMicClaim } from '../components/Mic';
import { Data } from './lab/Data';
import { Evaluate } from './lab/Evaluate';
import { Record } from './lab/Record';
import { Train } from './lab/Train';

type Tab = 'record' | 'train' | 'evaluate' | 'data';

export function Lab() {
  useMicClaim();
  const hasClips = useLab((s) => s.clips.length > 0);
  const [tab, setTab] = useState<Tab | null>(null);
  useEffect(() => void loadLab(), []);
  // Visitors with no clips of their own land on the evidence rather than an empty recorder.
  const current = tab ?? (hasClips ? 'record' : 'evaluate');
  return (
    <Page
      wide
      title="Show your work"
      intro="Record drops, train the classifier on this device, and test it on rooms it has never heard."
    >
      <div className="mb-10 max-w-xl">
        <Segmented<Tab>
          label="Lab section"
          value={current}
          onChange={setTab}
          options={[
            { value: 'record', label: 'Record' },
            { value: 'train', label: 'Train' },
            { value: 'evaluate', label: 'Evaluate' },
            { value: 'data', label: 'Data' },
          ]}
        />
      </div>
      {current === 'record' && <Record />}
      {current === 'train' && <Train onDone={() => setTab('evaluate')} />}
      {current === 'evaluate' && <Evaluate />}
      {current === 'data' && <Data />}
    </Page>
  );
}
