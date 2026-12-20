'use strict';
// Built-in answers for classic coding problems, in Python, JavaScript, Java and C++. Works with no model and no internet.
// match(text) -> { problem, lang } | null ;  render(hit) -> markdown with the idea, the code and the complexity.

const LANGS = [
  ['python', /\b(?:python|py|python3)\b/i, 'Python'],
  ['javascript', /\b(?:javascript|js|node(?:\.?js)?|typescript)\b/i, 'JavaScript'],
  ['java', /\bjava\b/i, 'Java'],
  ['cpp', /(?:\bc\+\+|\bcpp\b)/i, 'C++'],
  ['csharp', /(?:\bc#+|\bc[\s-]?sharp\b|\bcsharp\b|\.net\b)/i, 'C#'],
  ['c', /(?<![\w+#.])c(?![\w+#]|\s*[-\/]\s*\w)\b(?!\s*(?:\+|#))/i, 'C'],
  ['go', /\b(?:golang|go (?:code|program|language)|in go)\b/i, 'Go'],
  ['rust', /\brust\b/i, 'Rust'], ['php', /\bphp\b/i, 'PHP'], ['ruby', /\bruby\b/i, 'Ruby'], ['kotlin', /\bkotlin\b/i, 'Kotlin'], ['swift', /\bswift\b/i, 'Swift']
];
// closest language we do have, for the ones we don't
const NEAREST = { csharp: 'java', go: 'c', rust: 'cpp', php: 'javascript', ruby: 'python', kotlin: 'java', swift: 'java' };
const langOf = t => { for (const [id, re] of LANGS) if (re.test(t)) return id; return 'python'; };
const langName = id => (LANGS.find(l => l[0] === id) || [])[2] || id;

const P = [];
const add = (id, re, title, idea, time, space, example, code) => P.push({ id, re, title, idea, time, space, example, code });

add('two-sum', /\b(?:two|2)[\s-]?sum\b/i, 'Two Sum',
  'Walk through the list once and remember each number you have seen in a dictionary (value → index). For each number, the partner you need is `target - number`; if it is already in the dictionary you have the answer, otherwise store the current number and move on.',
  'O(n)', 'O(n)', 'nums = [2, 7, 11, 15], target = 9 → [0, 1]', {
    python: `def two_sum(nums, target):
    seen = {}                      # value -> index
    for i, n in enumerate(nums):
        need = target - n
        if need in seen:
            return [seen[need], i]
        seen[n] = i
    return []                      # no pair found

print(two_sum([2, 7, 11, 15], 9))  # [0, 1]`,
    javascript: `function twoSum(nums, target) {
  const seen = new Map();            // value -> index
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];                         // no pair found
}

console.log(twoSum([2, 7, 11, 15], 9)); // [0, 1]`,
    java: `import java.util.*;

public class TwoSum {
    public static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();   // value -> index
        for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) return new int[]{seen.get(need), i};
            seen.put(nums[i], i);
        }
        return new int[]{};                             // no pair found
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(twoSum(new int[]{2, 7, 11, 15}, 9))); // [0, 1]
    }
}`,
    cpp: `#include <iostream>
#include <unordered_map>
#include <vector>
using namespace std;

vector<int> twoSum(const vector<int>& nums, int target) {
    unordered_map<int, int> seen;              // value -> index
    for (int i = 0; i < (int)nums.size(); i++) {
        int need = target - nums[i];
        if (seen.count(need)) return {seen[need], i};
        seen[nums[i]] = i;
    }
    return {};                                 // no pair found
}

int main() {
    auto r = twoSum({2, 7, 11, 15}, 9);
    cout << r[0] << " " << r[1] << endl;       // 0 1
}`
  });

add('reverse-string', /\breverse\s+(?:a\s+|the\s+|given\s+)?(?:string|word|text|sentence)\b|\bstring\s+reversal\b/i, 'Reverse a string',
  'Read the characters from the end to the start and join them back together. Most languages offer a short built-in way; the loop version shows what happens underneath.',
  'O(n)', 'O(n)', '"hello" → "olleh"', {
    python: `def reverse_string(s):
    return s[::-1]                 # slice with a step of -1

print(reverse_string("hello"))     # olleh`,
    javascript: `function reverseString(s) {
  return s.split("").reverse().join("");
}

console.log(reverseString("hello")); // olleh`,
    java: `public class ReverseString {
    public static String reverse(String s) {
        return new StringBuilder(s).reverse().toString();
    }

    public static void main(String[] args) {
        System.out.println(reverse("hello")); // olleh
    }
}`,
    cpp: `#include <algorithm>
#include <iostream>
#include <string>
using namespace std;

string reverseString(string s) {
    reverse(s.begin(), s.end());
    return s;
}

int main() {
    cout << reverseString("hello") << endl; // olleh
}`
  });

add('palindrome', /\bpalindrome\b/i, 'Palindrome check',
  'A palindrome reads the same forwards and backwards. Keep only letters and digits, ignore case, then compare the text with its reverse (or compare from both ends with two pointers).',
  'O(n)', 'O(n)', '"A man, a plan, a canal: Panama" → True', {
    python: `def is_palindrome(s):
    cleaned = [c.lower() for c in s if c.isalnum()]
    return cleaned == cleaned[::-1]

print(is_palindrome("A man, a plan, a canal: Panama"))  # True
print(is_palindrome("hello"))                            # False`,
    javascript: `function isPalindrome(s) {
  const cleaned = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return cleaned === cleaned.split("").reverse().join("");
}

console.log(isPalindrome("A man, a plan, a canal: Panama")); // true
console.log(isPalindrome("hello"));                          // false`,
    java: `public class Palindrome {
    public static boolean isPalindrome(String s) {
        String t = s.toLowerCase().replaceAll("[^a-z0-9]", "");
        int i = 0, j = t.length() - 1;
        while (i < j) {
            if (t.charAt(i++) != t.charAt(j--)) return false;
        }
        return true;
    }

    public static void main(String[] args) {
        System.out.println(isPalindrome("A man, a plan, a canal: Panama")); // true
        System.out.println(isPalindrome("hello"));                          // false
    }
}`,
    cpp: `#include <cctype>
#include <iostream>
#include <string>
using namespace std;

bool isPalindrome(const string& s) {
    string t;
    for (char c : s) if (isalnum((unsigned char)c)) t += tolower((unsigned char)c);
    int i = 0, j = (int)t.size() - 1;
    while (i < j) if (t[i++] != t[j--]) return false;
    return true;
}

int main() {
    cout << boolalpha << isPalindrome("A man, a plan, a canal: Panama") << endl; // true
    cout << boolalpha << isPalindrome("hello") << endl;                          // false
}`
  });

add('fibonacci', /\bfibonacci\b|\bfibo\b/i, 'Fibonacci series',
  'Each number is the sum of the two before it (0, 1, 1, 2, 3, 5, 8 …). Keep just the last two values and update them in a loop. This is fast and uses no extra memory, unlike the plain recursive version, which repeats the same work exponentially.',
  'O(n)', 'O(1)', 'n = 8 → 0 1 1 2 3 5 8 13', {
    python: `def fibonacci(n):
    """Return the first n Fibonacci numbers."""
    result, a, b = [], 0, 1
    for _ in range(n):
        result.append(a)
        a, b = b, a + b
    return result

print(fibonacci(8))   # [0, 1, 1, 2, 3, 5, 8, 13]`,
    javascript: `function fibonacci(n) {
  const result = [];
  let a = 0, b = 1;
  for (let i = 0; i < n; i++) {
    result.push(a);
    [a, b] = [b, a + b];
  }
  return result;
}

console.log(fibonacci(8)); // [0, 1, 1, 2, 3, 5, 8, 13]`,
    java: `import java.util.*;

public class Fibonacci {
    public static List<Long> fibonacci(int n) {
        List<Long> result = new ArrayList<>();
        long a = 0, b = 1;
        for (int i = 0; i < n; i++) {
            result.add(a);
            long next = a + b;
            a = b;
            b = next;
        }
        return result;
    }

    public static void main(String[] args) {
        System.out.println(fibonacci(8)); // [0, 1, 1, 2, 3, 5, 8, 13]
    }
}`,
    cpp: `#include <iostream>
#include <vector>
using namespace std;

vector<long long> fibonacci(int n) {
    vector<long long> result;
    long long a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        result.push_back(a);
        long long next = a + b;
        a = b;
        b = next;
    }
    return result;
}

int main() {
    for (long long x : fibonacci(8)) cout << x << " "; // 0 1 1 2 3 5 8 13
    cout << endl;
}`
  });

add('factorial', /\bfactorial\b/i, 'Factorial',
  'n! is the product of all whole numbers from 1 to n, with 0! defined as 1. Multiply in a loop (recursion also works, but a loop avoids deep call stacks).',
  'O(n)', 'O(1)', '5! = 120', {
    python: `def factorial(n):
    if n < 0:
        raise ValueError("factorial is not defined for negative numbers")
    result = 1
    for i in range(2, n + 1):
        result *= i
    return result

print(factorial(5))   # 120`,
    javascript: `function factorial(n) {
  if (n < 0) throw new Error("factorial is not defined for negative numbers");
  let result = 1n;                       // BigInt keeps large results exact
  for (let i = 2n; i <= BigInt(n); i++) result *= i;
  return result;
}

console.log(factorial(5).toString()); // 120`,
    java: `import java.math.BigInteger;

public class Factorial {
    public static BigInteger factorial(int n) {
        if (n < 0) throw new IllegalArgumentException("negative input");
        BigInteger result = BigInteger.ONE;
        for (int i = 2; i <= n; i++) result = result.multiply(BigInteger.valueOf(i));
        return result;
    }

    public static void main(String[] args) {
        System.out.println(factorial(5)); // 120
    }
}`,
    cpp: `#include <iostream>
#include <stdexcept>
using namespace std;

unsigned long long factorial(int n) {
    if (n < 0) throw invalid_argument("negative input");
    unsigned long long result = 1;           // fits up to 20!
    for (int i = 2; i <= n; i++) result *= i;
    return result;
}

int main() {
    cout << factorial(5) << endl; // 120
}`
  });

add('prime', /\bprime\s+(?:number|check|checker|or not)|\b(?:check|is|test)\b.*\bprime\b|\bprimality\b/i, 'Prime number check',
  'A prime has no divisors other than 1 and itself. It is enough to test divisors up to the square root of n, because any factor larger than that pairs with a smaller one.',
  'O(√n)', 'O(1)', '29 → True, 30 → False', {
    python: `def is_prime(n):
    if n < 2:
        return False
    i = 2
    while i * i <= n:
        if n % i == 0:
            return False
        i += 1
    return True

print(is_prime(29), is_prime(30))   # True False`,
    javascript: `function isPrime(n) {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return true;
}

console.log(isPrime(29), isPrime(30)); // true false`,
    java: `public class PrimeCheck {
    public static boolean isPrime(int n) {
        if (n < 2) return false;
        for (int i = 2; (long) i * i <= n; i++) {
            if (n % i == 0) return false;
        }
        return true;
    }

    public static void main(String[] args) {
        System.out.println(isPrime(29) + " " + isPrime(30)); // true false
    }
}`,
    cpp: `#include <iostream>
using namespace std;

bool isPrime(int n) {
    if (n < 2) return false;
    for (long long i = 2; i * i <= n; i++)
        if (n % i == 0) return false;
    return true;
}

int main() {
    cout << boolalpha << isPrime(29) << " " << isPrime(30) << endl; // true false
}`
  });

add('binary-search', /\bbinary\s+search\b/i, 'Binary search',
  'On a sorted list, compare the target with the middle element and throw away the half that cannot contain it. Repeat until you find the target or the range is empty.',
  'O(log n)', 'O(1)', 'nums = [1, 3, 5, 7, 9, 11], target = 7 → index 3', {
    python: `def binary_search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1                      # not found

print(binary_search([1, 3, 5, 7, 9, 11], 7))   # 3`,
    javascript: `function binarySearch(nums, target) {
  let lo = 0, hi = nums.length - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (nums[mid] === target) return mid;
    if (nums[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1; // not found
}

console.log(binarySearch([1, 3, 5, 7, 9, 11], 7)); // 3`,
    java: `public class BinarySearch {
    public static int search(int[] nums, int target) {
        int lo = 0, hi = nums.length - 1;
        while (lo <= hi) {
            int mid = lo + (hi - lo) / 2;      // avoids overflow
            if (nums[mid] == target) return mid;
            if (nums[mid] < target) lo = mid + 1;
            else hi = mid - 1;
        }
        return -1; // not found
    }

    public static void main(String[] args) {
        System.out.println(search(new int[]{1, 3, 5, 7, 9, 11}, 7)); // 3
    }
}`,
    cpp: `#include <iostream>
#include <vector>
using namespace std;

int binarySearch(const vector<int>& nums, int target) {
    int lo = 0, hi = (int)nums.size() - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid] == target) return mid;
        if (nums[mid] < target) lo = mid + 1;
        else hi = mid - 1;
    }
    return -1; // not found
}

int main() {
    cout << binarySearch({1, 3, 5, 7, 9, 11}, 7) << endl; // 3
}`
  });

add('bubble-sort', /\bbubble\s+sort\b/i, 'Bubble sort',
  'Repeatedly step through the list and swap neighbouring items that are in the wrong order. After each pass the largest remaining item has "bubbled" to the end. Stop early when a pass makes no swaps.',
  'O(n²) (O(n) if already sorted)', 'O(1)', '[5, 1, 4, 2, 8] → [1, 2, 4, 5, 8]', {
    python: `def bubble_sort(a):
    a = list(a)
    n = len(a)
    for i in range(n - 1):
        swapped = False
        for j in range(n - 1 - i):
            if a[j] > a[j + 1]:
                a[j], a[j + 1] = a[j + 1], a[j]
                swapped = True
        if not swapped:            # already sorted
            break
    return a

print(bubble_sort([5, 1, 4, 2, 8]))   # [1, 2, 4, 5, 8]`,
    javascript: `function bubbleSort(input) {
  const a = [...input];
  for (let i = 0; i < a.length - 1; i++) {
    let swapped = false;
    for (let j = 0; j < a.length - 1 - i; j++) {
      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swapped = true;
      }
    }
    if (!swapped) break; // already sorted
  }
  return a;
}

console.log(bubbleSort([5, 1, 4, 2, 8])); // [1, 2, 4, 5, 8]`,
    java: `import java.util.*;

public class BubbleSort {
    public static int[] bubbleSort(int[] input) {
        int[] a = input.clone();
        for (int i = 0; i < a.length - 1; i++) {
            boolean swapped = false;
            for (int j = 0; j < a.length - 1 - i; j++) {
                if (a[j] > a[j + 1]) {
                    int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t;
                    swapped = true;
                }
            }
            if (!swapped) break; // already sorted
        }
        return a;
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(bubbleSort(new int[]{5, 1, 4, 2, 8}))); // [1, 2, 4, 5, 8]
    }
}`,
    cpp: `#include <iostream>
#include <utility>
#include <vector>
using namespace std;

vector<int> bubbleSort(vector<int> a) {
    for (size_t i = 0; i + 1 < a.size(); i++) {
        bool swapped = false;
        for (size_t j = 0; j + 1 < a.size() - i; j++) {
            if (a[j] > a[j + 1]) { swap(a[j], a[j + 1]); swapped = true; }
        }
        if (!swapped) break; // already sorted
    }
    return a;
}

int main() {
    for (int x : bubbleSort({5, 1, 4, 2, 8})) cout << x << " "; // 1 2 4 5 8
    cout << endl;
}`
  });

add('merge-sort', /\bmerge\s+sort\b/i, 'Merge sort',
  'Split the list in half, sort each half recursively, then merge the two sorted halves by repeatedly taking the smaller front item. Dividing the work this way keeps the running time at n log n even in the worst case.',
  'O(n log n)', 'O(n)', '[38, 27, 43, 3, 9, 82, 10] → [3, 9, 10, 27, 38, 43, 82]', {
    python: `def merge_sort(a):
    if len(a) <= 1:
        return a
    mid = len(a) // 2
    left, right = merge_sort(a[:mid]), merge_sort(a[mid:])
    merged, i, j = [], 0, 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            merged.append(left[i]); i += 1
        else:
            merged.append(right[j]); j += 1
    return merged + left[i:] + right[j:]

print(merge_sort([38, 27, 43, 3, 9, 82, 10]))   # [3, 9, 10, 27, 38, 43, 82]`,
    javascript: `function mergeSort(a) {
  if (a.length <= 1) return a;
  const mid = Math.floor(a.length / 2);
  const left = mergeSort(a.slice(0, mid)), right = mergeSort(a.slice(mid));
  const merged = [];
  let i = 0, j = 0;
  while (i < left.length && j < right.length) {
    merged.push(left[i] <= right[j] ? left[i++] : right[j++]);
  }
  return merged.concat(left.slice(i), right.slice(j));
}

console.log(mergeSort([38, 27, 43, 3, 9, 82, 10])); // [3, 9, 10, 27, 38, 43, 82]`,
    java: `import java.util.*;

public class MergeSort {
    public static int[] mergeSort(int[] a) {
        if (a.length <= 1) return a;
        int mid = a.length / 2;
        int[] left = mergeSort(Arrays.copyOfRange(a, 0, mid));
        int[] right = mergeSort(Arrays.copyOfRange(a, mid, a.length));
        int[] merged = new int[a.length];
        int i = 0, j = 0, k = 0;
        while (i < left.length && j < right.length)
            merged[k++] = left[i] <= right[j] ? left[i++] : right[j++];
        while (i < left.length) merged[k++] = left[i++];
        while (j < right.length) merged[k++] = right[j++];
        return merged;
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(mergeSort(new int[]{38, 27, 43, 3, 9, 82, 10})));
        // [3, 9, 10, 27, 38, 43, 82]
    }
}`,
    cpp: `#include <iostream>
#include <vector>
using namespace std;

vector<int> mergeSort(const vector<int>& a) {
    if (a.size() <= 1) return a;
    size_t mid = a.size() / 2;
    vector<int> left = mergeSort(vector<int>(a.begin(), a.begin() + mid));
    vector<int> right = mergeSort(vector<int>(a.begin() + mid, a.end()));
    vector<int> merged;
    size_t i = 0, j = 0;
    while (i < left.size() && j < right.size())
        merged.push_back(left[i] <= right[j] ? left[i++] : right[j++]);
    while (i < left.size()) merged.push_back(left[i++]);
    while (j < right.size()) merged.push_back(right[j++]);
    return merged;
}

int main() {
    for (int x : mergeSort({38, 27, 43, 3, 9, 82, 10})) cout << x << " "; // 3 9 10 27 38 43 82
    cout << endl;
}`
  });

add('fizzbuzz', /\bfizz\s*-?\s*buzz\b/i, 'FizzBuzz',
  'Count from 1 to n. Print "FizzBuzz" for multiples of both 3 and 5, "Fizz" for multiples of 3, "Buzz" for multiples of 5, and the number itself otherwise. Test the combined case first.',
  'O(n)', 'O(1)', 'n = 15 → 1 2 Fizz 4 Buzz Fizz 7 8 Fizz Buzz 11 Fizz 13 14 FizzBuzz', {
    python: `def fizzbuzz(n):
    for i in range(1, n + 1):
        if i % 15 == 0:
            print("FizzBuzz")
        elif i % 3 == 0:
            print("Fizz")
        elif i % 5 == 0:
            print("Buzz")
        else:
            print(i)

fizzbuzz(15)`,
    javascript: `function fizzbuzz(n) {
  for (let i = 1; i <= n; i++) {
    if (i % 15 === 0) console.log("FizzBuzz");
    else if (i % 3 === 0) console.log("Fizz");
    else if (i % 5 === 0) console.log("Buzz");
    else console.log(i);
  }
}

fizzbuzz(15);`,
    java: `public class FizzBuzz {
    public static void main(String[] args) {
        int n = 15;
        for (int i = 1; i <= n; i++) {
            if (i % 15 == 0) System.out.println("FizzBuzz");
            else if (i % 3 == 0) System.out.println("Fizz");
            else if (i % 5 == 0) System.out.println("Buzz");
            else System.out.println(i);
        }
    }
}`,
    cpp: `#include <iostream>
using namespace std;

int main() {
    int n = 15;
    for (int i = 1; i <= n; i++) {
        if (i % 15 == 0) cout << "FizzBuzz\\n";
        else if (i % 3 == 0) cout << "Fizz\\n";
        else if (i % 5 == 0) cout << "Buzz\\n";
        else cout << i << "\\n";
    }
}`
  });

add('anagram', /\banagrams?\b/i, 'Anagram check',
  'Two words are anagrams if they use exactly the same letters the same number of times. Count the letters of each word (ignoring case and spaces) and compare the counts.',
  'O(n)', 'O(1) for a fixed alphabet', '"listen", "silent" → True', {
    python: `from collections import Counter

def is_anagram(a, b):
    clean = lambda s: Counter(c.lower() for c in s if c.isalnum())
    return clean(a) == clean(b)

print(is_anagram("listen", "silent"))   # True
print(is_anagram("hello", "world"))     # False`,
    javascript: `function isAnagram(a, b) {
  const count = s => {
    const m = {};
    for (const c of s.toLowerCase().replace(/[^a-z0-9]/g, "")) m[c] = (m[c] || 0) + 1;
    return m;
  };
  const x = count(a), y = count(b);
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  return [...keys].every(k => x[k] === y[k]);
}

console.log(isAnagram("listen", "silent")); // true
console.log(isAnagram("hello", "world"));   // false`,
    java: `import java.util.*;

public class Anagram {
    public static boolean isAnagram(String a, String b) {
        char[] x = a.toLowerCase().replaceAll("[^a-z0-9]", "").toCharArray();
        char[] y = b.toLowerCase().replaceAll("[^a-z0-9]", "").toCharArray();
        Arrays.sort(x);
        Arrays.sort(y);
        return Arrays.equals(x, y);
    }

    public static void main(String[] args) {
        System.out.println(isAnagram("listen", "silent")); // true
        System.out.println(isAnagram("hello", "world"));   // false
    }
}`,
    cpp: `#include <algorithm>
#include <cctype>
#include <iostream>
#include <string>
using namespace std;

string clean(const string& s) {
    string t;
    for (char c : s) if (isalnum((unsigned char)c)) t += tolower((unsigned char)c);
    sort(t.begin(), t.end());
    return t;
}

bool isAnagram(const string& a, const string& b) { return clean(a) == clean(b); }

int main() {
    cout << boolalpha << isAnagram("listen", "silent") << endl; // true
    cout << boolalpha << isAnagram("hello", "world") << endl;   // false
}`
  });

add('max-subarray', /\bmax(?:imum)?\s+sub-?array\b|\bkadane/i, 'Maximum subarray (Kadane\'s algorithm)',
  'Scan once while keeping the best sum of a subarray that ends at the current item. If the running sum becomes worse than starting fresh at the current item, start fresh. Track the largest sum seen.',
  'O(n)', 'O(1)', '[-2, 1, -3, 4, -1, 2, 1, -5, 4] → 6 (subarray [4, -1, 2, 1])', {
    python: `def max_subarray(nums):
    best = cur = nums[0]
    for n in nums[1:]:
        cur = max(n, cur + n)      # extend the run or start again here
        best = max(best, cur)
    return best

print(max_subarray([-2, 1, -3, 4, -1, 2, 1, -5, 4]))   # 6`,
    javascript: `function maxSubarray(nums) {
  let best = nums[0], cur = nums[0];
  for (let i = 1; i < nums.length; i++) {
    cur = Math.max(nums[i], cur + nums[i]); // extend the run or start again here
    best = Math.max(best, cur);
  }
  return best;
}

console.log(maxSubarray([-2, 1, -3, 4, -1, 2, 1, -5, 4])); // 6`,
    java: `public class MaxSubarray {
    public static int maxSubarray(int[] nums) {
        int best = nums[0], cur = nums[0];
        for (int i = 1; i < nums.length; i++) {
            cur = Math.max(nums[i], cur + nums[i]); // extend the run or start again here
            best = Math.max(best, cur);
        }
        return best;
    }

    public static void main(String[] args) {
        System.out.println(maxSubarray(new int[]{-2, 1, -3, 4, -1, 2, 1, -5, 4})); // 6
    }
}`,
    cpp: `#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

int maxSubarray(const vector<int>& nums) {
    int best = nums[0], cur = nums[0];
    for (size_t i = 1; i < nums.size(); i++) {
        cur = max(nums[i], cur + nums[i]);   // extend the run or start again here
        best = max(best, cur);
    }
    return best;
}

int main() {
    cout << maxSubarray({-2, 1, -3, 4, -1, 2, 1, -5, 4}) << endl; // 6
}`
  });

add('reverse-linked-list', /\breverse\s+(?:a\s+|the\s+)?(?:singly\s+)?linked\s+list\b/i, 'Reverse a linked list',
  'Walk down the list and flip each node\'s `next` pointer to point at the previous node. Keep three references: the previous node, the current node, and the next node you are about to visit.',
  'O(n)', 'O(1)', '1 → 2 → 3 → 4 becomes 4 → 3 → 2 → 1', {
    python: `class Node:
    def __init__(self, val, next=None):
        self.val, self.next = val, next

def reverse_list(head):
    prev = None
    while head:
        head.next, prev, head = prev, head, head.next
    return prev

head = Node(1, Node(2, Node(3, Node(4))))
node = reverse_list(head)
while node:
    print(node.val, end=" ")   # 4 3 2 1
    node = node.next`,
    javascript: `class Node {
  constructor(val, next = null) { this.val = val; this.next = next; }
}

function reverseList(head) {
  let prev = null;
  while (head) {
    const next = head.next;
    head.next = prev;
    prev = head;
    head = next;
  }
  return prev;
}

let node = reverseList(new Node(1, new Node(2, new Node(3, new Node(4)))));
const out = [];
while (node) { out.push(node.val); node = node.next; }
console.log(out.join(" ")); // 4 3 2 1`,
    java: `public class ReverseLinkedList {
    static class Node {
        int val; Node next;
        Node(int val, Node next) { this.val = val; this.next = next; }
    }

    static Node reverse(Node head) {
        Node prev = null;
        while (head != null) {
            Node next = head.next;
            head.next = prev;
            prev = head;
            head = next;
        }
        return prev;
    }

    public static void main(String[] args) {
        Node node = reverse(new Node(1, new Node(2, new Node(3, new Node(4, null)))));
        StringBuilder sb = new StringBuilder();
        for (; node != null; node = node.next) sb.append(node.val).append(' ');
        System.out.println(sb.toString().trim()); // 4 3 2 1
    }
}`,
    cpp: `#include <iostream>
using namespace std;

struct Node {
    int val; Node* next;
    Node(int v, Node* n = nullptr) : val(v), next(n) {}
};

Node* reverseList(Node* head) {
    Node* prev = nullptr;
    while (head) {
        Node* next = head->next;
        head->next = prev;
        prev = head;
        head = next;
    }
    return prev;
}

int main() {
    Node* node = reverseList(new Node(1, new Node(2, new Node(3, new Node(4)))));
    for (; node; node = node->next) cout << node->val << " "; // 4 3 2 1
    cout << endl;
}`
  });

add('gcd', /\bgcd\b|\bhcf\b|greatest\s+common\s+(?:divisor|factor)|highest\s+common\s+factor/i, 'GCD (greatest common divisor)',
  'Euclid\'s algorithm: the GCD of a and b equals the GCD of b and the remainder of a ÷ b. Repeat until the remainder is 0; the last non-zero value is the answer.',
  'O(log min(a, b))', 'O(1)', 'gcd(48, 18) = 6', {
    python: `def gcd(a, b):
    while b:
        a, b = b, a % b
    return abs(a)

print(gcd(48, 18))   # 6`,
    javascript: `function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return Math.abs(a);
}

console.log(gcd(48, 18)); // 6`,
    java: `public class GCD {
    public static int gcd(int a, int b) {
        while (b != 0) {
            int t = a % b;
            a = b;
            b = t;
        }
        return Math.abs(a);
    }

    public static void main(String[] args) {
        System.out.println(gcd(48, 18)); // 6
    }
}`,
    cpp: `#include <iostream>
#include <numeric>
using namespace std;

int gcdOf(int a, int b) {
    while (b) { int t = a % b; a = b; b = t; }
    return a < 0 ? -a : a;
}

int main() {
    cout << gcdOf(48, 18) << endl;     // 6
    cout << gcd(48, 18) << endl;       // 6 (built in since C++17)
}`
  });

add('valid-parentheses', /\bvalid\s+parenthes[ei]s\b|\bbalanced\s+(?:parenthes[ei]s|brackets|parentheses)\b|\bbracket\s+matching\b/i, 'Valid parentheses',
  'Use a stack. Push every opening bracket. When you see a closing bracket, the most recent opening bracket must be its partner; pop it and compare. The string is valid only if no mismatch occurs and the stack is empty at the end.',
  'O(n)', 'O(n)', '"{[()]}" → True, "([)]" → False', {
    python: `def is_valid(s):
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    for ch in s:
        if ch in pairs.values():
            stack.append(ch)
        elif ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                return False
    return not stack

print(is_valid("{[()]}"))   # True
print(is_valid("([)]"))     # False`,
    javascript: `function isValid(s) {
  const pairs = { ")": "(", "]": "[", "}": "{" };
  const stack = [];
  for (const ch of s) {
    if (Object.values(pairs).includes(ch)) stack.push(ch);
    else if (ch in pairs) {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}

console.log(isValid("{[()]}")); // true
console.log(isValid("([)]"));   // false`,
    java: `import java.util.*;

public class ValidParentheses {
    public static boolean isValid(String s) {
        Deque<Character> stack = new ArrayDeque<>();
        for (char ch : s.toCharArray()) {
            if (ch == '(' || ch == '[' || ch == '{') {
                stack.push(ch);
            } else if (ch == ')' || ch == ']' || ch == '}') {
                if (stack.isEmpty()) return false;
                char open = stack.pop();
                if ((ch == ')' && open != '(') || (ch == ']' && open != '[') || (ch == '}' && open != '{')) return false;
            }
        }
        return stack.isEmpty();
    }

    public static void main(String[] args) {
        System.out.println(isValid("{[()]}")); // true
        System.out.println(isValid("([)]"));   // false
    }
}`,
    cpp: `#include <iostream>
#include <stack>
#include <string>
using namespace std;

bool isValid(const string& s) {
    stack<char> st;
    for (char ch : s) {
        if (ch == '(' || ch == '[' || ch == '{') st.push(ch);
        else if (ch == ')' || ch == ']' || ch == '}') {
            if (st.empty()) return false;
            char open = st.top(); st.pop();
            if ((ch == ')' && open != '(') || (ch == ']' && open != '[') || (ch == '}' && open != '{')) return false;
        }
    }
    return st.empty();
}

int main() {
    cout << boolalpha << isValid("{[()]}") << endl; // true
    cout << boolalpha << isValid("([)]") << endl;   // false
}`
  });

/** Does the text ask for code for a problem we know?  -> { problem, lang } */
function match(text) {
  const t = String(text || '');
  if (!/\b(?:code|program|programs|function|script|snippet|solution|implementation|implement|algorithm|write|solve|how to)\b|\bin\s+(?:python|java|javascript|js|c\+\+|cpp|c#+|c|csharp|go|rust|php|ruby|kotlin|swift)\b/i.test(t)) return null;
  const problem = P.find(p => p.re.test(t)); if (!problem) return null;
  return { problem, lang: langOf(t) };
}
/** Does the text look like a request for code at all (even for a problem we do not have)? */
const wantsCode = t => /^(?:please\s+)?(?:give|write|show|provide|generate|create|make|need|send)\b(?:\s+me)?\s+(?:a\s+|an\s+|the\s+|some\s+)?(?:\w+\s+){0,3}?(?:code|program|function|script|snippet|query)\b|\bcode\s+for\b|\bprogram\s+(?:for|to)\b/i.test(String(t || ''));
const fence = { python: 'python', javascript: 'javascript', java: 'java', cpp: 'cpp', c: 'c' };
function render(hit) {
  const { problem: p } = hit; let lang = hit.lang, note = '';
  if (!p.code[lang]) { const alt = p.code[NEAREST[lang]] ? NEAREST[lang] : 'python'; note = `\n_I don't have a ${langName(lang)} version of this one yet, so here it is in ${langName(alt)}, which is the closest I have. Python, JavaScript, Java, C and C++ are built in._\n`; lang = alt; }
  return `**${p.title}** (${langName(lang)})\n\n${p.idea}\n${note}\n\`\`\`${fence[lang]}\n${p.code[lang]}\n\`\`\`\n\n- **Example:** ${p.example}\n- **Time:** ${p.time}\n- **Extra space:** ${p.space}\n\nAsk for another language, for example "${p.title.toLowerCase().replace(/ \(.*/, '')} in Java", and I'll switch.`;
}
for (const [id, src] of Object.entries(require('./code_c'))) { const pr = P.find(x => x.id === id); if (pr) pr.code.c = src; }
const list = () => P.map(p => p.title.replace(/ \(.*/, '')).join(', ');
module.exports = { match, render, wantsCode, list, PROBLEMS: P, langOf };
