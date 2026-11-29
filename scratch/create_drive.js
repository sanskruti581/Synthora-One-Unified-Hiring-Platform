// create_drive.js – creates a hiring drive via backend API
// Uses native fetch (Node 18+). Adjust if needed.
import fs from 'fs';
import path from 'path';
import fetch from 'node-fetch'; // fallback if native not available

const apiBase = process.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

async function main() {
  const jobDescPath = path.resolve('dummy_job.pdf');
  const studentFilePath = path.resolve('email_addresses.csv'); // CSV accepted

  const form = new FormData();
  form.append('driveName', 'Full Stack Developer Hiring Drive - Basic');
  form.append('jobRole', 'Full Stack Developer');
  form.append('examDate', '2026-11-28');
  form.append('examTime', '20:49');
  form.append('examEndTime', '21:44');
  form.append('durationMinutes', '20');
  form.append('aptitudeCutoff', '2');
  form.append('timeZone', 'Asia/Kolkata');
  // optional fields
  form.append('codingCutoff', '0');
  form.append('rounds', JSON.stringify(['Aptitude','Coding','Technical Oral','HR']));
  form.append('jobDescription', fs.createReadStream(jobDescPath));
  form.append('studentFile', fs.createReadStream(studentFilePath));

  const response = await fetch(`${apiBase}/drives`, {
    method: 'POST',
    headers: {
      // Authorization header if needed – assuming company auth not enforced for demo
    },
    body: form,
  });
  const data = await response.json();
  console.log('Status:', response.status);
  console.log('Response:', JSON.stringify(data, null, 2));
}

main().catch(err => console.error('Error:', err));

