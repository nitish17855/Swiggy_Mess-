import { loadLocalEnvFile } from '../server/src/config/env.js';
loadLocalEnvFile();
try {
  const r = await fetch('http://127.0.0.1:' + Number(process.env.CAMPUS_PORT || 4210) + '/api/proof');
  const data = await r.json();
  console.table(data.calls);
  if (!data.calls.every((c) => c.ok)) {
    console.error(
      'BLOCKED · Complete sign-in, restaurant selection and dish search in the running site.',
    );
    process.exitCode = 1;
  }
} catch {
  console.error('BLOCKED · Start the local app with npm run dev and check CAMPUS_PORT.');
  process.exitCode = 1;
}
