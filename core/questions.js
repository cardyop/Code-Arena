// Built-in questions, used when no AI key is set or the AI cannot be reached.
// The first option is always the right one here; options are shuffled before they are shown.
const bank = {
    beginner: [
        ['What does a loop do?', ['Repeats a block of code', 'Stores a single value', 'Connects to the internet', 'Deletes a file'], 'for loops'],
        ['In Python, what does len("code") return?', ['4', '3', '5', '"code"'], 'strings'],
        ['What is a variable?', ['A name that refers to a value', 'A type of loop', 'A programming language', 'An error message'], 'variables'],
        ['In most languages, what is the position of the first item in a list?', ['0', '1', '-1', 'It has no position'], 'indexing and slicing'],
        ['What does an if statement do?', ['Runs code only when a condition is true', 'Repeats code forever', 'Creates a function', 'Imports a library'], 'if statements'],
        ['In Python, what does 7 % 3 give?', ['1', '2', '2.33', '21'], 'operators'],
        ['Which value is a boolean?', ['True', '"True"', '10', '[True, False]'], 'data types'],
        ['In Python, what does print("2" + "3") show?', ['23', '5', '6', 'An error'], 'type conversion'],
        ['What does a function\'s return statement do?', ['Sends a value back to the caller', 'Restarts the function', 'Prints to the screen', 'Declares a variable'], 'functions'],
        ['Which operator checks if two values are equal in Python?', ['==', '=', ':=', '=>'], 'operators']
    ],
    intermediate: [
        ['Which data structure works as "last in, first out"?', ['Stack', 'Queue', 'Set', 'Hash map'], 'stacks and queues'],
        ['What must a list be before you can use binary search on it?', ['Sorted', 'Empty', 'Reversed', 'Made only of integers'], 'binary search'],
        ['What is the average time to look up a key in a hash map?', ['O(1)', 'O(n)', 'O(log n)', 'O(n²)'], 'hash maps'],
        ['What does a recursive function need so it does not run forever?', ['A base case', 'A global variable', 'A for loop', 'A return type'], 'recursion'],
        ['In Python, what does [1, 2, 3][-1] give?', ['3', '1', 'An error', '[3]'], 'references and copying'],
        ['In Python, a = [1]; b = a; b.append(2). What is a?', ['[1, 2]', '[1]', '[2]', 'An error'], 'references and copying'],
        ['Which HTTP method is normally used to fetch data without changing it?', ['GET', 'POST', 'DELETE', 'PATCH'], 'HTTP basics'],
        ['In JavaScript, what does typeof [] return?', ['"object"', '"array"', '"list"', '"undefined"'], 'JavaScript equality and types']
    ],
    advanced: [
        ['What is the worst-case time of quicksort with a poor choice of pivot?', ['O(n²)', 'O(n log n)', 'O(n)', 'O(log n)'], 'sorting algorithms'],
        ['Which search finds the shortest path in a graph where all edges have equal weight?', ['Breadth-first search', 'Depth-first search', 'Binary search', 'Linear search'], 'graph traversal'],
        ['What is a race condition?', ['A result that depends on the timing of concurrent operations', 'A loop that runs too fast', 'Two functions with the same name', 'A slow database query'], 'concurrency'],
        ['What is the main cost of adding a database index?', ['Slower writes and more storage', 'Slower reads', 'Lost rows', 'Fewer columns allowed'], 'database indexes'],
        ['Which technique stores results of repeated subproblems?', ['Memoization', 'Inheritance', 'Polling', 'Linting'], 'dynamic programming'],
        ['What prevents SQL injection most reliably?', ['Parameterised queries', 'Hiding error messages', 'Using longer table names', 'Compressing the query'], 'web security'],
        ['What is the time complexity of building a heap from n items with the standard bottom-up method?', ['O(n)', 'O(n log n)', 'O(n²)', 'O(log n)'], 'heaps']
    ],
    expert: [
        ['Under a network partition, what does the CAP theorem say a distributed system must choose between?', ['Consistency and availability', 'Caching and performance', 'Speed and storage', 'Reads and writes'], 'distributed systems'],
        ['Which algorithm finds shortest paths when some edge weights are negative but there are no negative cycles?', ['Bellman-Ford', 'Dijkstra', 'Prim', 'Kruskal'], 'advanced graph algorithms'],
        ['What is the amortised cost of appending to a dynamic array that doubles when full?', ['O(1)', 'O(n)', 'O(log n)', 'O(n log n)'], 'amortised analysis'],
        ['What is the lower bound for the worst case of any comparison-based sort?', ['Ω(n log n)', 'Ω(n)', 'Ω(n²)', 'Ω(log n)'], 'complexity theory'],
        ['Which set of conditions is required for a deadlock?', ['Mutual exclusion, hold and wait, no preemption, circular wait', 'Low memory, high CPU, slow disk, busy network', 'Recursion, iteration, branching, sequencing', 'Atomicity, consistency, isolation, durability'], 'operating system scheduling']
    ]
}
// asked: every question this player has seen, newest first.
// topic: a topic the player missed before, used if there is a new question about it.
function fromBank(level, asked = [], topic = null) {
    const list = bank[level] || bank.beginner
    const fresh = list.filter(q => !asked.includes(q[0]))
    const onTopic = fresh.filter(q => q[2] === topic), pool = onTopic.length ? onTopic : fresh
    // When all have been seen, use the one seen longest ago.
    const [question, options, about] = pool.length ? pool[Math.floor(Math.random() * pool.length)]
        : [...list].sort((a, b) => asked.indexOf(b[0]) - asked.indexOf(a[0]))[0]
    const order = options.map((text, i) => ({ text, right: i === 0, r: Math.random() })).sort((a, b) => a.r - b.r)
    return { question, options: order.map(o => o.text), correct: 'ABCD'[order.findIndex(o => o.right)], explanation: '', topic: about, source: 'built-in', repeat: !fresh.length }
}
module.exports = { bank, fromBank }
