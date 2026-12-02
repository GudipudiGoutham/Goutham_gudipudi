'use strict';
/**
 * Starting content, taken from Goutham Gudipudi's resume.
 * It is loaded on the first start (empty data folder). After that, edit everything
 * from the admin portal. `npm run seed -- --force` resets the website content
 * (profile + sections) back to this file; messages, meetings and tasks are kept.
 *
 * The phone number is intentionally NOT stored here because this repository is
 * public. Add it from Admin → Profile → Public phone.
 */
const models = require('./models');

function seedIfEmpty(force = false) {
  const hasContent = Object.keys(models.CONTENT_SECTIONS).some((k) => models.content[k].all().length) || models.profile.get().updatedAt;
  if (hasContent && !force) return false;
  if (force) for (const k of Object.keys(models.CONTENT_SECTIONS)) models.content[k].replaceAll([]);

  models.profile.set({
    name: 'Goutham Gudipudi',
    title: 'Data Engineer',
    tagline: 'I build scalable data pipelines, ETL workflows and trusted datasets with SQL, Python and Microsoft Azure.',
    about: [
      'Data Engineer with an M.S. in Computer Science and hands-on industry experience building scalable data pipelines and ETL processes for analytics and reporting.',
      'I am an expert in SQL — advanced SQL, window functions and query optimization — plus PL/SQL stored procedures and functions on SQL Server and Oracle. I build data integration and ingestion workflows with Azure Data Factory, Informatica, SSIS and Python, with a strong focus on data quality, validation and reconciliation.',
      'I design relational tables, views and indexes, deliver trusted datasets for Tableau and Power BI, and have hands-on experience applying Generative AI and LLMs to data engineering work.',
    ].join('\n\n'),
    location: 'Tempe, AZ',
    email: 'gudipudigouthamms@gmail.com',
    phone: '',
    yearsExperience: '1+',
    availableForWork: true,
    socials: { github: 'https://github.com/GudipudiGoutham', linkedin: 'https://www.linkedin.com/in/gouthamgudipudi/', twitter: '', website: '' },
    resumeUrl: 'assets/Goutham_Gudipudi_Data_Engineer.pdf',
  });

  models.settings.set({
    siteTitle: 'Goutham Gudipudi — Data Engineer',
    metaDescription: 'Goutham Gudipudi — Data Engineer specialising in SQL, ETL, data pipelines and Microsoft Azure.',
  });

  const add = (section, list) => list.forEach((r) => models.content[section].insert(models.cleanRecord(section, r)));

  add('experience', [
    {
      role: 'Software Engineer', company: 'Sparc Technology Services Inc.', location: 'Burlington, NJ', employmentType: 'Full-time',
      startDate: '2025-07', current: true,
      summary: 'Building and maintaining data pipelines, ETL processes and database logic for enterprise applications and reporting.',
      highlights: [
        'Build and maintain data pipelines and ETL processes that extract data from Oracle, SQL Server, CSV and Excel sources, transform it to business rules, and load clean datasets into target databases for application and reporting use.',
        'Perform data quality checks on extracted data using SQL scripts and Python utilities, validating records, correcting errors, and tracing defects across ETL workflows, stored procedures and database records to root cause.',
        'Write advanced SQL and PL/SQL — stored procedures, functions, views, CTEs and window functions — to process customer, order and transaction data in enterprise applications.',
        'Design and modify relational tables, views, indexes and stored procedures to meet application requirements, contributing to physical data structures that integrate with backend services and ETL jobs.',
        'Optimize query and data-retrieval performance by analyzing execution plans, joins, filters and indexes, reducing unnecessary processing and improving response times across database and ETL workloads.',
        'Develop and enhance SSIS packages for data integration between Oracle and SQL Server, with validation and transformation logic built into each workflow.',
        'Automate data ingestion, cleansing and transformation with Python and Pandas, preparing data for scheduled ETL jobs and database loads.',
        'Apply Generative AI, LLMs and prompt engineering to SQL development, code generation, documentation and automation of repetitive data-processing tasks.',
        'Write, test and deploy data processing code through code reviews and Git/GitHub version control, and provide production support and documentation for data workflows.',
      ].join('\n'),
      tech: 'SQL, PL/SQL, Oracle, SQL Server, SSIS, Python, Pandas, Generative AI, Git',
    },
    {
      role: 'Software Engineer', company: 'Promates', location: 'Haymarket, VA', employmentType: 'Full-time',
      startDate: '2025-04', endDate: '2025-06',
      summary: 'Built cloud data pipelines and ETL workflows that turned data from multiple business systems into reporting-ready datasets.',
      highlights: [
        'Built cloud data pipelines in Microsoft Azure using Azure Data Factory to orchestrate data movement between databases, cloud storage and reporting environments, including scheduling, dependencies and monitoring.',
        'Designed and maintained Informatica ETL workflows with mappings, lookups, filters and validation to integrate data from multiple business systems for analytics.',
        'Collaborated with cross-functional business analysts and stakeholders to translate data requirements and KPI definitions into ETL workflows, SQL logic and data pipelines.',
        'Wrote advanced SQL (window functions, aggregations, CASE expressions, subqueries, joins) to calculate business metrics and build datasets for sales and operational reporting.',
        'Ingested external data through REST APIs with Python, parsing and validating JSON and XML responses for downstream ETL and analysis.',
        'Created data profiling and data quality checks in Python to detect missing values, duplicates, outliers and unexpected patterns in large datasets of sales, customer and product data.',
        'Prepared and validated datasets for Tableau and Power BI, reconciling metric differences with reporting teams so dashboards matched ETL-processed data.',
        'Automated recurring data-preparation and reporting tasks with Python and scheduled workflows, reducing manual file preparation and improving consistency.',
      ].join('\n'),
      tech: 'Azure Data Factory, Informatica, SQL, Python, REST APIs, Tableau, Power BI',
    },
    {
      role: 'Graduate Teaching Assistant', company: 'Northern Arizona University', location: 'Flagstaff, AZ', employmentType: 'Part-time',
      startDate: '2023-08', endDate: '2024-12',
      summary: 'Taught web development and mentored student teams.',
      highlights: [
        'Taught HTML, CSS, JavaScript and responsive web design to 100+ students through coding labs, workshops and office hours.',
        'Reviewed programming assignments and mentored team projects on code quality, testing, debugging and implementation.',
      ].join('\n'),
      tech: 'HTML, CSS, JavaScript',
    },
  ]);

  add('education', [
    { degree: 'M.S. in Computer Science', institution: 'Northern Arizona University', location: 'Flagstaff, AZ', startDate: '2023-08', endDate: '2024-12' },
    { degree: "Bachelor's in Electronics & Communication Engineering", institution: 'Vignan University', location: 'India', startDate: '2019-06', endDate: '2023-05' },
  ]);

  // No proficiency percentages (the resume doesn't give any), so skills show as tags grouped by category.
  const skillGroups = {
    Languages: ['SQL', 'Python', 'T-SQL', 'PL/SQL', 'Java', 'C', 'JavaScript'],
    'ETL & Orchestration': ['Azure Data Factory', 'Informatica', 'SSIS', 'SQL Server Agent'],
    Databases: ['SQL Server', 'Oracle', 'MySQL'],
    'Data Engineering': ['Data Pipelines', 'ETL', 'Data Integration', 'Data Ingestion', 'Data Quality Checks', 'Data Profiling', 'Data Validation', 'Data Reconciliation', 'Source-to-Target Mapping', 'Relational Database Design'],
    'SQL Development': ['Advanced SQL', 'Window Functions', 'Query Optimization', 'Stored Procedures', 'User-Defined Functions', 'CTEs', 'Indexing', 'Execution Plans'],
    'Python Libraries': ['Pandas', 'NumPy', 'SQLAlchemy', 'Requests', 'OpenPyXL'],
    Cloud: ['Microsoft Azure', 'Azure Data Factory', 'Cloud Storage'],
    'APIs & Formats': ['REST APIs', 'JSON', 'XML', 'CSV', 'Excel'],
    'AI & GenAI': ['Generative AI', 'LLMs', 'Prompt Engineering', 'RAG', 'Embeddings', 'Vector Search', 'NLP'],
    'BI & Reporting': ['Tableau', 'Power BI', 'Excel'],
    'Tools & Practices': ['Git', 'GitHub', 'Code Reviews', 'VS Code', 'Jupyter', 'SSMS', 'Oracle SQL Developer', 'Agile', 'SDLC'],
  };
  let order = 0;
  add('skills', Object.entries(skillGroups).flatMap(([category, names]) => names.map((name) => ({ name, category, level: '', order: order++ }))));

  add('certifications', [
    { name: 'Certified Python Developer', issuer: 'Python Institute', credentialUrl: 'https://verify.openedg.org/?id=Wu6y.baPF.Q1x5' },
    { name: 'Oracle Database SQL Certified Associate (1Z0-071)', issuer: 'Oracle', credentialUrl: 'https://catalog-education.oracle.com/ords/certview/sharebadge?id=E3A495DAC94485C6A53345D037B5803291074E5C25E75A7BE2EF28FD0E1291A6' },
    { name: 'Deep Learning', issuer: 'NPTEL', credentialUrl: 'https://archive.nptel.ac.in/noc/Ecertificate/?q=NPTEL22CS124S6434294710049323' },
    { name: 'Programming in Java', issuer: 'NPTEL', credentialUrl: 'https://archive.nptel.ac.in/noc/Ecertificate/?q=NPTEL21CS56S2354121903133757' },
  ]);

  // The resume lists no projects; this site itself is a real one. Add more from Admin → Projects.
  add('projects', [
    {
      title: 'AI-Powered Portfolio Platform', category: 'Web & AI', featured: true, order: 1,
      summary: 'This website — a full-stack portfolio with a CMS and an AI assistant.',
      description: 'Node.js/Express platform with an admin CMS, contact mailing, SMS alerts, a meeting scheduler with calendar invites, a daily planner digest, and Mike — a Claude-powered chatbot grounded in the portfolio data.',
      tech: 'Node.js, Express, JavaScript, Claude API, Twilio, Nodemailer',
      repoUrl: 'https://github.com/GudipudiGoutham/Goutham_gudipudi',
    },
  ]);

  console.log(force ? '[seed] website content reset from server/seed.js' : '[seed] starting content created — edit it in the admin portal');
  return true;
}

if (require.main === module) {
  seedIfEmpty(process.argv.includes('--force'));
}

module.exports = { seedIfEmpty };
