export type SupportedLanguage = 'Python' | 'Java' | 'C';

export function isSupportedLanguage(value: string): value is SupportedLanguage {
  return value === 'Python' || value === 'Java' || value === 'C';
}

export const STARTER_CODE: Record<SupportedLanguage, string> = {
  Python: 'numbers = [10, 20, 30]\ntotal = 0\n\nfor n in numbers:\n    total += n\n\nprint(total)',
  Java: `public class Main {
    public static void main(String[] args) {
        int total = 0;
        for (int i = 1; i <= 3; i++) {
            total += i;
        }
        System.out.println(total);
    }
}`,
  C: `#include <stdio.h>

int main(void) {
    int total = 0;
    for (int i = 0; i < 3; i++) {
        total += i;
    }
    printf("%d\\n", total);
    return 0;
}`,
};

export interface CodeExample {
  id: string;
  title: string;
  language: SupportedLanguage;
  description: string;
  code: string;
  input: string;
  expectedOutput: string;
}

export const CODE_EXAMPLES: CodeExample[] = [
  {
    id: 'python-sum-list',
    title: 'Sum a list',
    language: 'Python',
    description: 'Watch a loop accumulate a total.',
    code: STARTER_CODE.Python,
    input: '',
    expectedOutput: '60',
  },
  {
    id: 'python-stack',
    title: 'Use a stack',
    language: 'Python',
    description: 'Push values onto a list, then pop the top value.',
    code: 'stack = []\nstack.append(10)\nstack.append(20)\ntop = stack.pop()\nprint(top)',
    input: '',
    expectedOutput: '20',
  },
  {
    id: 'java-sum-loop',
    title: 'Sum a loop',
    language: 'Java',
    description: 'Trace a loop updating a variable.',
    code: STARTER_CODE.Java,
    input: '',
    expectedOutput: '6',
  },
  {
    id: 'java-queue',
    title: 'Use a queue',
    language: 'Java',
    description: 'Add two values to a queue and remove the first.',
    code: `import java.util.ArrayDeque;
import java.util.Queue;

public class Main {
    public static void main(String[] args) {
        Queue<Integer> queue = new ArrayDeque<>();
        queue.add(10);
        queue.add(20);
        System.out.println(queue.remove());
    }
}`,
    input: '',
    expectedOutput: '10',
  },
  {
    id: 'c-sum-loop',
    title: 'Sum a loop',
    language: 'C',
    description: 'Trace a loop updating a variable.',
    code: STARTER_CODE.C,
    input: '',
    expectedOutput: '3',
  },
  {
    id: 'c-read-input',
    title: 'Read two numbers',
    language: 'C',
    description: 'Read values from stdin and print their sum.',
    code: `#include <stdio.h>

int main(void) {
    int first = 0;
    int second = 0;
    if (scanf("%d %d", &first, &second) != 2) {
        return 1;
    }
    printf("%d\\n", first + second);
    return 0;
}`,
    input: '6 7\n',
    expectedOutput: '13',
  },
];
