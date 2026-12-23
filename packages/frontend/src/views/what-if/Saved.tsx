import type { IndexedNetwork } from '@rayfin-app/shared';
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { hrefTo } from '@/app/router';
import {
  useDeleteScenario,
  useSaveScenario,
  useScenarios,
} from '@/backend/queries';
import type { SavedScenario } from '@/backend/types';
import {
  fromParams,
  isEmpty,
  toParams,
  type WhatIf,
} from '@/model/what-if';
import { CopyButton } from '@/ui/CopyButton';
import { date, money } from '@/ui/format';

interface SavedProps {
  state: WhatIf;
  net: IndexedNetwork;
  lostProfitUsd: number;
  onOpen: (state: WhatIf) => void;
}

/** Keeps a what-if for later. Others see it only through a link. */
export function Saved({ state, net, lostProfitUsd, onOpen }: SavedProps) {
  const { data: scenarios = [], isError } = useScenarios();
  const save = useSaveScenario();
  const [name, setName] = useState('');
  const query = new URLSearchParams(toParams(state)).toString();
  const known = scenarios.find((s) => s.definition === query);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(
      {
        id: crypto.randomUUID(),
        name: name.trim(),
        kind: state.quake ? 'quake' : 'outage',
        definition: query,
        lostProfitUsd,
      },
      { onSuccess: () => setName('') }
    );
  };
  const link = `${window.location.origin}${window.location.pathname}${hrefTo('what-if', null, toParams(state))}`;

  return (
    <>
      {!isEmpty(state) && (
        <section className="panel-part">
          <h2>Save or share</h2>
          {known ? (
            <p>Saved as “{known.name}”.</p>
          ) : (
            <form className="save-form" onSubmit={submit}>
              <label className="field">
                <span className="sr-only">Name</span>
                <input
                  required
                  maxLength={120}
                  placeholder="Give it a name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="button"
                disabled={save.isPending || !name.trim()}
              >
                {save.isPending ? 'Saving' : 'Save'}
              </button>
            </form>
          )}
          {save.isError && (
            <p className="problem" role="alert">
              It was not saved. Check your connection and try again.
            </p>
          )}
          <CopyButton text={link} label="Copy link" />
          <p className="quiet">
            Only you can see what you save. The link shows all of it to any
            colleague who can open this app.
          </p>
        </section>
      )}
      {(scenarios.length > 0 || isError) && (
        <section className="panel-part">
          <h2>Saved by you</h2>
          {isError && <p className="problem">Your saved ones could not be read.</p>}
          <ul className="saved-list">
            {scenarios.map((scenario) => (
              <SavedLine
                key={scenario.id}
                scenario={scenario}
                onOpen={() =>
                  onOpen(fromParams(new URLSearchParams(scenario.definition), net))
                }
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function SavedLine({
  scenario,
  onOpen,
}: {
  scenario: SavedScenario;
  onOpen: () => void;
}) {
  const remove = useDeleteScenario();
  const [isAsking, setAsking] = useState(false);
  return (
    <li>
      <button type="button" className="text-button" onClick={onOpen}>
        {scenario.name}
      </button>
      <span className="number">
        {money(scenario.lostProfitUsd)} on {date(scenario.updatedAt)}
      </span>
      {isAsking ? (
        <span className="saved-ask">
          <button
            type="button"
            className="text-button"
            disabled={remove.isPending}
            onClick={() => remove.mutate(scenario.id)}
          >
            {remove.isPending ? 'Deleting' : 'Delete it'}
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => setAsking(false)}
          >
            Keep it
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="icon-button"
          aria-label={`Delete ${scenario.name}`}
          onClick={() => setAsking(true)}
        >
          <Trash2 size={15} />
        </button>
      )}
      {remove.isError && (
        <p className="problem" role="alert">
          It was not deleted. Check your connection and try again.
        </p>
      )}
    </li>
  );
}
