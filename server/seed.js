'use strict';
/**
 * Sample content so the site looks complete on first launch.
 * Replace everything from the admin portal — nothing here is required.
 */
const models = require('./models');

function seedIfEmpty(force = false) {
  const hasContent = Object.keys(models.CONTENT_SECTIONS).some((k) => models.content[k].all().length) || models.profile.get().updatedAt;
  if (hasContent && !force) return false;

  models.profile.set({
    name: 'Goutham Gudipudi',
    title: 'Software Engineer',
    tagline: 'I design and build scalable web applications, cloud services and AI-powered products.',
    about: "I'm a software engineer who enjoys turning complex problems into simple, elegant products. I work across the stack — from crafting responsive interfaces to designing APIs, data pipelines and cloud infrastructure.\n\nI care about clean code, measurable impact and continuous learning. Outside of work I explore new technologies, contribute to side projects and mentor aspiring developers.\n\n(Edit this text from the admin portal → Profile.)",
    location: 'India',
    email: 'hello@example.com',
    yearsExperience: '3+',
    availableForWork: true,
    socials: { github: 'https://github.com/', linkedin: 'https://www.linkedin.com/', twitter: '', website: '' },
  });

  const add = (section, list) => list.forEach((r) => models.content[section].insert(models.cleanRecord(section, r)));

  add('experience', [
    { role: 'Software Engineer', company: 'Your Current Company', location: 'Hyderabad, India', employmentType: 'Full-time', startDate: '2024-01', current: true,
      summary: 'Building customer-facing web platforms and internal tooling.',
      highlights: 'Led migration of a monolith to microservices, cutting deploy time by 60%\nBuilt real-time dashboards used by 2,000+ users\nIntroduced automated testing, raising coverage from 35% to 85%', tech: 'Node.js, React, AWS, PostgreSQL' },
    { role: 'Software Engineering Intern', company: 'Previous Company', location: 'Remote', employmentType: 'Internship', startDate: '2023-05', endDate: '2023-12',
      summary: 'Worked on REST APIs and data processing jobs.', highlights: 'Shipped 3 production features\nOptimised SQL queries, reducing p95 latency by 40%', tech: 'Python, Flask, Docker' },
  ]);
  add('education', [
    { degree: 'Master of Science', field: 'Computer Science', institution: 'Your University', startDate: '2022-08', endDate: '2024-05', grade: 'GPA 3.8/4.0', description: 'Focus on distributed systems and machine learning.' },
    { degree: 'Bachelor of Technology', field: 'Computer Science & Engineering', institution: 'Your College', startDate: '2018-07', endDate: '2022-05', grade: 'CGPA 8.5/10' },
  ]);
  add('skills', [
    ['JavaScript', 'Languages', 92], ['TypeScript', 'Languages', 85], ['Python', 'Languages', 88], ['Java', 'Languages', 75], ['SQL', 'Languages', 85],
    ['React', 'Frameworks', 90], ['Node.js', 'Frameworks', 90], ['Express', 'Frameworks', 88], ['Next.js', 'Frameworks', 78],
    ['AWS', 'Cloud & DevOps', 80], ['Docker', 'Cloud & DevOps', 82], ['CI/CD', 'Cloud & DevOps', 78],
    ['Git', 'Tools', 92], ['PostgreSQL', 'Tools', 82], ['MongoDB', 'Tools', 78],
  ].map(([name, category, level], i) => ({ name, category, level, order: i })));
  add('certifications', [
    { name: 'AWS Certified Solutions Architect – Associate', issuer: 'Amazon Web Services', issueDate: '2024-06', credentialUrl: 'https://aws.amazon.com/certification/' },
    { name: 'Professional Scrum Master I', issuer: 'Scrum.org', issueDate: '2023-11' },
  ]);
  add('projects', [
    { title: 'AI Portfolio with Mike', summary: 'This website — a dynamic portfolio with an AI assistant.', description: 'Full-stack portfolio with an admin CMS, meeting scheduler, daily planner, email + SMS notifications and a Claude-powered chatbot.', tech: 'Node.js, Express, Claude API, Twilio', category: 'Web', featured: true, order: 1, repoUrl: 'https://github.com/' },
    { title: 'Real-time Analytics Dashboard', summary: 'Streaming metrics with sub-second updates.', description: 'Event pipeline and dashboard visualising live product metrics for thousands of users.', tech: 'React, WebSockets, Redis', category: 'Web', featured: true, order: 2 },
    { title: 'Smart Expense Tracker', summary: 'Mobile-first expense tracking with ML categorisation.', description: 'Automatically categorises transactions and forecasts monthly spend.', tech: 'Python, FastAPI, scikit-learn', category: 'AI/ML', order: 3 },
  ]);
  console.log('[seed] sample content created — edit it in the admin portal');
  return true;
}

if (require.main === module) {
  seedIfEmpty(process.argv.includes('--force'));
}

module.exports = { seedIfEmpty };
