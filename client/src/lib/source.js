export function sourceName(status) {
  if (!status) return 'Checking source…';
  if (status.sourceMode==='mock') return status.localTransportAvailable?'Local MCP simulator':'Fixture data';
  const environment=status.sourceMode==='staging'?'Staging':'Production';
  if (!status.remoteConfigured) return environment+' · setup needed';
  if (!status.connected) return environment+' · disconnected';
  if (!status.lastSuccess) return environment+(status.inspectorLog?.[0]?.ok===false?' · search failed':' · signed in');
  return status.sourceMode==='staging'?'Staging data':'Live menu discovery';
}

export function attribution(offer) {
  if (offer.isExamplePreseeded) return 'Demo kitchen';
  if (offer.sourceMode==='mock') return offer.sourceAttribution==='Fixture data'?'Fixture data':'Local MCP simulator';
  return offer.sourceMode==='staging'?'Staging data':'Live menu discovery';
}