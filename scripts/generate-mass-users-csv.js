#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const PREFIX = '20260421';
const GROUP_COUNT = 3;
const STUDENTS_PER_GROUP = 20;
const ROLE = 'USER';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SPECIAL = '@$!%*?&#';
const ALL = LOWER + UPPER + DIGITS + SPECIAL;
const MIN_PASSWORD_LENGTH = 8;

function randomChar(chars) {
  return chars[Math.floor(Math.random() * chars.length)];
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generatePassword() {
  const required = [
    randomChar(LOWER),
    randomChar(UPPER),
    randomChar(DIGITS),
    randomChar(SPECIAL),
  ];

  const remaining = Array.from(
    { length: MIN_PASSWORD_LENGTH - required.length },
    () => randomChar(ALL),
  );

  return shuffle([...required, ...remaining]).join('');
}

function csvEscape(value) {
  const stringValue = String(value ?? '');
  if (
    stringValue.includes(',') ||
    stringValue.includes('"') ||
    stringValue.includes('\n') ||
    stringValue.includes('\r')
  ) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
}

function generateRows() {
  const rows = [];
  const halfGroup = STUDENTS_PER_GROUP / 2;

  for (let group = 1; group <= GROUP_COUNT; group++) {
    for (let student = 1; student <= STUDENTS_PER_GROUP; student++) {
      const condition = student <= halfGroup ? 'T' : 'C';
      const ldapUsername = `${PREFIX}_G${group}_S${student}${condition}`;

      rows.push({
        ldapUsername,
        role: ROLE,
        givenName: `estudiante_${student}`,
        lastName: `grupo_${group}`,
        email: `${ldapUsername.toLowerCase()}@email.com`,
        program: 'Programa General',
        semester: 1,
        password: generatePassword(),
        imageUrl: '',
      });
    }
  }

  return rows;
}

function main() {
  const outputArg = process.argv[2];
  const outputPath = outputArg
    ? path.resolve(process.cwd(), outputArg)
    : path.resolve(process.cwd(), 'mass-users-20260421.csv');
  const credentialsOutputPath = path.resolve(
    path.dirname(outputPath),
    `${path.parse(outputPath).name}-credentials.xlsx`,
  );

  const headers = [
    'ldapUsername',
    'role',
    'givenName',
    'lastName',
    'email',
    'program',
    'semester',
    'password',
    'imageUrl',
  ];

  const rows = generateRows();
  const lines = [headers.join(',')];

  for (const row of rows) {
    lines.push(headers.map((header) => csvEscape(row[header])).join(','));
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, lines.join('\n') + '\n', 'utf8');

  const credentialRows = rows.map((row) => [row.ldapUsername, row.password]);
  const credentialSheet = XLSX.utils.aoa_to_sheet([
    ['ldapUsername', 'password'],
    ...credentialRows,
  ]);
  const credentialWorkbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    credentialWorkbook,
    credentialSheet,
    'credentials',
  );
  XLSX.writeFile(credentialWorkbook, credentialsOutputPath, {
    compression: true,
  });

  console.log(`CSV generated: ${outputPath}`);
  console.log(`XLSX generated: ${credentialsOutputPath}`);
  console.log(`Rows generated: ${rows.length}`);
}

main();