export interface StructuredTopic {
  test: RegExp;
  title: string;
  definition: string;
  howItWorks?: string;
  applications: string[];
  advantages: string[];
  disadvantages: string[];
  uses: string[];
  beginnerExample?: string;
}

export const STRUCTURED_TOPICS: StructuredTopic[] = [
  {
    test: /\b(artificial intelligence|what is ai|\bai\b)\b/i,
    title: 'Artificial Intelligence (AI)',
    definition:
      'Artificial Intelligence is the field of computer science that builds systems capable of performing tasks normally requiring human intelligence — such as learning, reasoning, understanding language, seeing images, and making decisions.',
    howItWorks:
      'AI systems learn patterns from data using algorithms (especially machine learning and neural networks), then use those patterns to make predictions or generate outputs on new inputs.',
    applications: ['Virtual assistants (Siri, Alexa)', 'Recommendation systems (Netflix, YouTube)', 'Chatbots & AI copilots (ChatGPT, Gemini)', 'Autonomous vehicles', 'Medical imaging & diagnosis', 'Fraud detection'],
    advantages: ['Automates repetitive work', 'Processes huge datasets faster than humans', 'Available 24/7 without fatigue', 'Finds patterns humans may miss'],
    disadvantages: ['Can inherit biases from training data', 'High compute/energy cost', 'May hallucinate or give wrong answers', 'Requires large, quality datasets'],
    uses: ['Writing & summarization', 'Code assistance', 'Search & analytics', 'Customer support', 'Robotics'],
    beginnerExample: 'When you ask a chatbot a question, an AI model predicts the most helpful next words based on patterns it learned during training.',
  },
  {
    test: /\b(machine learning|what is ml|\bml\b)\b/i,
    title: 'Machine Learning (ML)',
    definition:
      'Machine Learning is a subset of AI where computers learn from data instead of being explicitly programmed with every rule.',
    howItWorks:
      'A model is trained on examples (input → output), adjusts its internal parameters to reduce prediction error, and is then evaluated on unseen data.',
    applications: ['Spam & fraud detection', 'Price & demand prediction', 'Image/voice recognition', 'Personalized recommendations'],
    advantages: ['Improves with more data', 'Handles complex nonlinear problems', 'Automates decision-making at scale'],
    disadvantages: ['Needs large labeled datasets', 'Can overfit to training data', 'Harder to explain than simple rules'],
    uses: ['Predicting customer churn', 'Detecting credit-card fraud', 'Forecasting sales'],
    beginnerExample: 'Show a model 1,000 emails labeled "spam" or "not spam"; it learns patterns and classifies a new email automatically.',
  },
  {
    test: /\b(deep learning|\bdl\b|neural networks?)\b/i,
    title: 'Deep Learning',
    definition:
      'Deep Learning is a subset of machine learning based on multi-layered artificial neural networks that automatically learn hierarchical features from raw data.',
    howItWorks:
      'Stacked layers transform inputs (pixels, words, audio) into increasingly abstract representations; backpropagation + gradient descent tune millions of weights.',
    applications: ['Computer vision', 'Speech recognition', 'Large Language Models (LLMs)', 'Medical image analysis'],
    advantages: ['Learns features automatically', 'State-of-the-art on vision, speech & language', 'Scales with data and GPUs'],
    disadvantages: ['Requires lots of data and compute', 'Expensive to train', 'Acts like a "black box"'],
    uses: ['Facial recognition', 'Real-time translation', 'Generative AI'],
  },
  {
    test: /\bpython\b/i,
    title: 'Python (Programming Language)',
    definition:
      'Python is a high-level, interpreted, general-purpose programming language created by Guido van Rossum in 1991, designed for readable, clean syntax.',
    howItWorks:
      'Python code is executed by an interpreter; dynamic typing and a huge standard library let you write programs quickly with fewer lines than C++ or Java.',
    applications: ['AI & Machine Learning', 'Data Science & Analytics', 'Web backends (Django, FastAPI, Flask)', 'Automation & scripting', 'DevOps tooling'],
    advantages: ['Easy to read and learn', 'Massive library ecosystem', 'Fast development', 'Great community support'],
    disadvantages: ['Slower than compiled languages (C++/Rust)', 'Dynamic typing can hide bugs', 'Not ideal for memory-critical systems'],
    uses: ['Training neural networks with PyTorch', 'Analyzing CSV data with pandas', 'Building REST APIs with FastAPI'],
    beginnerExample: '```python\nprint("Hello, World!")\n```',
  },
  {
    test: /^(?:what is (?:a |an )?)?computer\b/i,
    title: 'Computer',
    definition:
      'A computer is a programmable machine that automatically carries out sequences of arithmetic or logical operations (computations) on data.',
    howItWorks:
      'The CPU fetches instructions from memory, decodes them, and executes them using input devices; results are stored or shown via output devices.',
    applications: ['Scientific simulation', 'Business & finance', 'Communication', 'Education', 'Entertainment'],
    advantages: ['Extremely fast and accurate', 'Stores vast amounts of data', 'Automates repetitive tasks', 'Connects globally'],
    disadvantages: ['Needs power and maintenance', 'Can be vulnerable to malware', 'Requires skilled operation'],
    uses: ['Browsing the web', 'Running software', 'Processing data', 'Hosting servers'],
    beginnerExample: 'A smartphone, laptop, and the server behind this app are all computers — they differ mainly in size, speed, and purpose.',
  },
  {
    test: /\b(quantum computing|quantum computer)\b/i,
    title: 'Quantum Computing',
    definition:
      'Quantum computing uses quantum-mechanical phenomena — superposition, interference, and entanglement — to process information with qubits instead of classical bits.',
    howItWorks:
      'While a classical bit is 0 or 1, a qubit can exist in a combination of both states until measured; carefully designed quantum circuits amplify correct answers.',
    applications: ['Drug & material simulation', 'Cryptography (Shor\'s algorithm)', 'Optimization problems', 'Quantum chemistry'],
    advantages: ['Exponential speedups for specific problems', 'Simulates quantum systems naturally'],
    disadvantages: ['Extremely fragile (decoherence)', 'Needs near-zero temperatures', 'Still experimental; not a general laptop replacement'],
    uses: ['Breaking RSA encryption (future)', 'Finding better battery materials', 'Portfolio optimization'],
  },
  {
    test: /\b(tensorflow|keras|pytorch)\b/i,
    title: 'TensorFlow, Keras & PyTorch',
    definition:
      'TensorFlow and PyTorch are open-source deep-learning frameworks; Keras is a high-level Python API (now integrated with TensorFlow 2 / multi-backend Keras 3) for building neural networks quickly.',
    applications: ['Image classification', 'Natural language processing', 'Time-series forecasting', 'Generative models'],
    advantages: ['GPU acceleration', 'Pre-trained models available', 'Large ecosystem & community'],
    disadvantages: ['Steep learning curve for internals', 'Memory/compute heavy', 'RapidlyChanging APIs'],
    uses: ['Training a CNN on images', 'Fine-tuning an LLM', 'Deploying models to production'],
  },
  {
    test: /\b(software engineering)\b/i,
    title: 'Software Engineering',
    definition:
      'Software engineering is the systematic application of engineering principles to design, build, test, deploy, and maintain reliable software at scale.',
    applications: ['Web & mobile apps', 'Distributed systems', 'Embedded systems', 'Data platforms'],
    advantages: ['Producible, maintainable code', 'Lower bug rate via testing', 'Team collaboration at scale'],
    disadvantages: ['Requires planning and documentation', 'Changing requirements can add overhead'],
    uses: ['Designing APIs', 'Writing automated tests', 'CI/CD pipelines', 'System design interviews'],
  },
  {
    test: /\b(jwt|json web token)\b/i,
    title: 'JSON Web Token (JWT)',
    definition:
      'A JWT is a compact, digitally signed token used to securely transmit identity claims between a client and server.',
    howItWorks:
      'After login the server signs a token (header.payload.signature); the client sends it in the Authorization header, and the server verifies the signature without storing session state.',
    applications: ['Stateless API authentication', 'Microservice identity propagation', 'Single sign-on'],
    advantages: ['Stateless & scalable', 'Compact and self-contained', 'Works across services/domains'],
    disadvantages: ['Cannot easily revoke before expiry', 'Token size larger than session ID', 'Stolen token is valid until expiry'],
    uses: ['Short-lived access token (15m) + rotating refresh token in httpOnly cookie'],
  },
  {
    test: /\b(react|reactjs)\b/i,
    title: 'React',
    definition:
      'React is a JavaScript/TypeScript library for building interactive user interfaces from reusable components with declarative state-driven rendering.',
    applications: ['Single-page web apps', 'Dashboards', 'Mobile apps (React Native)'],
    advantages: ['Component reusability', 'Virtual DOM performance', 'Huge ecosystem', 'Strong TypeScript support'],
    disadvantages: ['Fast-moving ecosystem', 'Requires state-management discipline', 'SEO needs SSR/SSG setup'],
    uses: ['Kanban boards', 'Real-time chat UIs', 'Analytics dashboards'],
  },
  {
    test: /\b(docker|container)\b/i,
    title: 'Docker & Containers',
    definition:
      'Docker packages an application with its dependencies into a lightweight container image that runs consistently on any machine with the Docker runtime.',
    applications: ['Local dev environments', 'CI/CD', 'Microservices deployment'],
    advantages: ['"Works on my machine" solved', 'Fast startup', 'Isolated & reproducible'],
    disadvantages: ['Container orchestration adds complexity', 'Shared kernel security considerations'],
    uses: ['Running PostgreSQL locally', 'Building production API images'],
  },
  {
    test: /\b(git|github)\b/i,
    title: 'Git & GitHub',
    definition:
      'Git is a distributed version-control system; GitHub is a cloud platform hosting Git repositories with pull requests, issues, and CI.',
    applications: ['Source code history', 'Team collaboration', 'Code review', 'Open-source contributions'],
    advantages: ['Full local history', 'Branching is cheap', 'Audit trail & rollback'],
    disadvantages: ['Merge conflicts need resolution', 'Large binaries are inefficient'],
    uses: ['Feature branches', 'Pull request reviews', 'GitHub Actions CI'],
  },
  {
    test: /\b(cybersecurity|security)\b/i,
    title: 'Cybersecurity',
    definition:
      'Cybersecurity protects systems, networks, and data from unauthorized access, attacks, and damage.',
    applications: ['Authentication & authorization', 'Network defense', 'Data encryption', 'Incident response'],
    advantages: ['Protects user privacy', 'Prevents financial loss', 'Builds trust & compliance'],
    disadvantages: ['Constantly evolving threats', 'Requires ongoing investment and training'],
    uses: ['JWT + RBAC', 'Input validation', 'Rate limiting', 'Dependency auditing'],
  },
];

export function findStructuredTopic(prompt: string): StructuredTopic | null {
  return STRUCTURED_TOPICS.find((t) => t.test.test(prompt)) ?? null;
}

/** Formats a curated topic into a ChatGPT-style, beginner-friendly structured answer. */
export function formatStructuredTopic(topic: StructuredTopic): string {
  const lines: string[] = [`**${topic.title}**`, '', topic.definition, ''];
  if (topic.howItWorks) lines.push('**How it works**', topic.howItWorks, '');
  lines.push('**Applications**', ...topic.applications.map((x) => `• ${x}`), '');
  lines.push('**Advantages**', ...topic.advantages.map((x) => `• ${x}`), '');
  lines.push('**Disadvantages**', ...topic.disadvantages.map((x) => `• ${x}`), '');
  lines.push('**Common uses**', ...topic.uses.map((x) => `• ${x}`), '');
  if (topic.beginnerExample) lines.push('**Beginner example**', topic.beginnerExample);
  return lines.join('\n').trim();
}
