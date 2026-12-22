/**
 * Subject catalogue: engineering domains and the subjects inside them.
 * Students pick from this list, so "OS" and "Operating Systems" always match.
 *
 * To add a subject, add a line to its domain: [label, ...other names people use].
 * A subject's id is its label in lowercase with dashes ("Data Structures" -> data-structures).
 * Don't rename a label once students use it; add the new wording as another name instead.
 */
(function () {
  const DOMAINS = [
    { id: 'mathematics', name: 'Mathematics', subjects: [
      ['Calculus', 'integration', 'differentiation', 'multivariable calculus'],
      ['Linear Algebra', 'matrices'],
      ['Differential Equations', 'ode', 'pde'],
      ['Probability and Statistics', 'statistics', 'probability', 'stats'],
      ['Discrete Mathematics', 'discrete maths', 'discrete math', 'graph theory'],
      ['Numerical Methods', 'numerical analysis']
    ] },
    { id: 'basic-sciences', name: 'Basic Sciences', subjects: [
      ['Engineering Physics', 'physics'],
      ['Engineering Chemistry', 'chemistry', 'organic chemistry'],
      ['Biology for Engineers', 'biology'],
      ['Environmental Science', 'evs', 'environmental studies']
    ] },
    { id: 'computer-science', name: 'Computer Science', subjects: [
      ['Programming Fundamentals', 'programming', 'coding', 'c programming', 'c', 'python', 'java', 'c++'],
      ['Data Structures', 'dsa', 'data structures and algorithms', 'ds'],
      ['Algorithms', 'design and analysis of algorithms', 'daa'],
      ['Object-Oriented Programming', 'oop', 'oops', 'object oriented programming'],
      ['Database Systems', 'dbms', 'databases', 'sql', 'database management systems'],
      ['Operating Systems', 'os'],
      ['Computer Networks', 'networks', 'networking', 'cn'],
      ['Computer Architecture', 'computer organization', 'coa'],
      ['Software Engineering'],
      ['Web Development', 'web dev', 'html', 'javascript'],
      ['Machine Learning', 'ml', 'ai', 'artificial intelligence', 'deep learning']
    ] },
    { id: 'electronics', name: 'Electronics and Communication', subjects: [
      ['Basic Electronics', 'electronics'],
      ['Digital Electronics', 'digital logic', 'digital design', 'logic design'],
      ['Analog Circuits', 'analog electronics'],
      ['Signals and Systems', 'signals'],
      ['Communication Systems', 'analog communication', 'digital communication'],
      ['Microprocessors and Microcontrollers', 'microprocessors', 'microcontrollers', 'embedded systems'],
      ['Control Systems'],
      ['VLSI Design', 'vlsi']
    ] },
    { id: 'electrical', name: 'Electrical', subjects: [
      ['Basic Electrical Engineering', 'basic electrical', 'bee'],
      ['Circuit Theory', 'network analysis', 'circuits', 'network theory'],
      ['Electrical Machines', 'machines'],
      ['Power Systems'],
      ['Power Electronics'],
      ['Electromagnetic Fields', 'electromagnetics', 'emf', 'electromagnetism']
    ] },
    { id: 'mechanical', name: 'Mechanical', subjects: [
      ['Engineering Mechanics', 'mechanics', 'statics', 'dynamics'],
      ['Thermodynamics', 'thermo'],
      ['Fluid Mechanics', 'fluids'],
      ['Strength of Materials', 'som', 'mechanics of materials'],
      ['Heat Transfer'],
      ['Manufacturing Processes', 'manufacturing'],
      ['Machine Design'],
      ['Engineering Drawing', 'engineering graphics', 'cad', 'caed']
    ] },
    { id: 'civil', name: 'Civil', subjects: [
      ['Structural Analysis', 'structures'],
      ['Surveying'],
      ['Geotechnical Engineering', 'soil mechanics'],
      ['Concrete Technology', 'concrete'],
      ['Transportation Engineering'],
      ['Hydraulics', 'hydrology', 'water resources']
    ] },
    { id: 'communication-management', name: 'Communication and Management', subjects: [
      ['Technical Writing', 'essay writing', 'report writing', 'english'],
      ['Presentation Skills', 'public speaking', 'communication skills'],
      ['Engineering Economics', 'economics'],
      ['Project Management', 'management'],
      ['Aptitude and Reasoning', 'aptitude', 'placement preparation']
    ] }
  ];

  const clean = (text) => String(text || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const slug = (text) => clean(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const subjectsById = new Map();
  const idByName = new Map();
  const domains = DOMAINS.map((domain) => {
    const subjects = domain.subjects.map(([label, ...aliases]) => {
      const subject = { id: slug(label), label, domainId: domain.id, domainName: domain.name };
      subjectsById.set(subject.id, subject);
      [label, subject.id, ...aliases].forEach((name) => idByName.set(clean(name), subject.id));
      return subject;
    });
    return { id: domain.id, name: domain.name, subjects };
  });

  window.Catalog = {
    domains,
    slug,
    domain: (id) => domains.find((d) => d.id === id) || null,
    subject: (id) => subjectsById.get(id) || null,
    label: (id) => subjectsById.get(id)?.label || id,
    /** Subject id for anything a student may have typed, or null if it is not in the list. */
    resolve: (text) => idByName.get(clean(text)) || null,
    /** Unique subject ids for a stored list; entries that are not in the list are dropped. */
    resolveAll: (list) => [...new Set((Array.isArray(list) ? list : Object.values(list || {}))
      .map((item) => idByName.get(clean(item))).filter(Boolean))]
  };
})();
